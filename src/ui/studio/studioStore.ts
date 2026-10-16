import { R } from '../../core/registry'
import { useUI } from '../store'
import { emptySpatialDoc, isSpatial } from '../../core/spatial/types'
import { spatialCapabilities, spatialEditPermission } from '../../core/spatial/permissions'
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { ResonanceHint } from '../../core/sigil/resonance'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'
import { cloneDoc, sameDoc, shareDoc, shapesFrame } from '../../core/sigil/ops'
import type { V2 } from '../../core/math/vec'
import { game, onGameReplaced, saveNow } from '../runtime'

function archivedEditAllowed(before:SigilDoc,after:SigilDoc):boolean {
  if(isSpatial(before)&&isSpatial(after)){const missing=spatialEditPermission(before,after,spatialCapabilities(game.ctx()));if(missing){useUI.getState().toast({tone:'plain',titleKey:'spatial.permission',params:{research:t(R.research.get(missing)?.nameKey??missing)}});return false}}
  if(!game.state.flags['dimension.migrated'])return true
  return after.shapes.every(s=>{if(game.isUnlocked('prim',s.prim))return true;const old=before.shapes.find(o=>o.id===s.id);return !!old&&old.prim===s.prim&&JSON.stringify([old.p,old.bind,old.guide])===JSON.stringify([s.p,s.bind,s.guide])})
}
import { t } from '../../i18n'
import { guideFact } from '../guide/facts'
import { defaultPaintEditor, type PaintEditor } from '../../core/paint/drawing'

export interface Preview {
  doc: SigilDoc
  ids: string[]
}

interface StudioState {
  planarPaint: PaintEditor
  paintStatus?: 'pending'|'ready'|'limit'|'error'
  paintRetry: number
  paintOpenDesign?: string
  paintReturn?: {id:string;name:string;childId:string}
  canvasEpoch:number
  /** Recipe shown in the processing-purpose preview; not persisted with the drawing. */
  processingRecipe?: import('../../core/ink/types').InkId
  inkBrush?: { color: import('../../core/ink/types').InkId; amount: number; selectedOnly: boolean }
  spatialEditor?:import('../../core/economy/types').SpatialEditorState
  planarView?:{zoom:number;px:number;py:number}
  solveEnabled: boolean
  /** True only when both geometric and economic previews match this document. */
  solveReady: boolean
  designId?: string
  name: string
  doc: SigilDoc
  savedJson: string
  savedDoc?: SigilDoc
  /** Name as last saved (existing designs); a rename alone is a saveable change. */
  savedName: string
  undo: SigilDoc[]
  redo: SigilDoc[]
  selection: string[]
  tool: string
  rotationPhase: 'select' | 'center' | 'turn'
  rotationCenter?: V2
  rotationCandidate?: V2
  confirmRotation(): void
  chooseRotationCenter(): void
  resetRotationCenter(): void
  backRotation(): void
  starVariant: { n: number; k: number }
  /** Per-tool variant for curve primitives (rose petals, cycloid cusps, spiral turns / winding). */
  curveVariant: Record<string, Record<string, number>>
  /** Design number embedded by the sub-sigil tool. */
  subDid: number
  symN: number
  snap: boolean
  guideMode: boolean
  /** Display only; hidden guides remain in the document and snapping index. */
  showGuides: boolean
  setGuideVisibility(visible: boolean): void
  focusRule?: string
  /** Shapes highlighted from the resonance list. */
  focusShapes?: string[]
  changeFocus?: { current: string[]; old: import('../../core/sigil/types').ShapeDef[]; points: V2[]; oldPoints: V2[] }
  /** Inspect one core without changing the document or geometric selection. */
  coreHover?: string
  coreTarget?: { id: string; nonce: number }
  locateCore(id: string): void
  /** Near-miss relations of the current document. */
  hints: ResonanceHint[]
  hoverShape?: string
  /** One-shot trace of freshly discovered rules / named sigils. */
  reveal?: import('./reveal').Reveal
  preview?: Preview
  showLabels: boolean
  labelsPinned: boolean
  commandMenu?: 'all' | 'mirror'
  fitSelection: number
  /** Replays the ring-inscription rite (set when a changed inscription is saved). */
  insRite?: number
  /** Active trial: the design is analysed and scored under its constraints. */
  trial?: string
  /** Explicitly open a design / new canvas; resume restores the persisted working draft. */
  load(designId?: string, opts?: { resume?: boolean; dimension?: 2|3 }): void
  commit(doc: SigilDoc, select?: string[]): void
  /** Replace without undo; persist coalesces writes after 300 ms quiet, at most 2 s apart. Call snapshot() first. */
  live(doc: SigilDoc, persist?: boolean): void
  snapshot(): void
  undoAct(): void
  redoAct(): void
  select(ids: string[]): void
  setTool(tool: string): void
  set(p: Partial<StudioState>): void
  markSaved(designId: string, name: string): void
}

const MAX_UNDO = 120
// Snapshot arrays still retain one reference per shape; bound those as well.
const HISTORY_SHAPES = 240_000
const historySizes=new WeakMap<SigilDoc,number>()
const historySize=(doc:SigilDoc)=>{
  let n=historySizes.get(doc)
  if(n===undefined){n=doc.shapes.length+(doc.spatial?.objects.length??0)+(doc.areaPaint?.fills.reduce((n,f)=>n+f.loops.reduce((n,l)=>n+l.length,0),0)??0);historySizes.set(doc,n)}
  return n
}
const history = (docs: SigilDoc[], latest: SigilDoc): SigilDoc[] => {
  const out: SigilDoc[] = [latest]
  let shapes = historySize(latest)
  for (let i = docs.length - 1; i >= 0 && out.length < MAX_UNDO; i--) {
    const count=historySize(docs[i])
    if (shapes + count > HISTORY_SHAPES) break
    out.push(docs[i]); shapes += count
  }
  return out.reverse()
}
let dragBase: SigilDoc | undefined
let studioLoaded = false
let draftOwner = game.state
const dimensionBuffers = new Map<number, Partial<StudioState>>()

// Live text edits already update the in-memory draft. Coalesce whole-save writes
// off the input event; commits and runtime exit saves still persist immediately.
let liveSaveTimer: ReturnType<typeof setTimeout> | undefined
let liveSaveStarted: number | undefined
let liveSaveContent = false
const cancelLiveSave = () => {
  clearTimeout(liveSaveTimer); liveSaveTimer = undefined; liveSaveStarted = undefined; liveSaveContent = false
}
const saveDraftNow = () => { cancelLiveSave(); saveNow() }
const scheduleLiveSave = (content = false) => {
  liveSaveContent ||= content
  liveSaveStarted ??= Date.now()
  clearTimeout(liveSaveTimer)
  liveSaveTimer = setTimeout(saveDraftNow, Math.max(0, Math.min(300, 2000 - (Date.now() - liveSaveStarted))))
}

const contentChanged = (a: StudioState, b: StudioState) =>
  a.solveEnabled !== b.solveEnabled || a.doc !== b.doc || a.name !== b.name || a.designId !== b.designId || a.trial !== b.trial

const draftChanged=(a:StudioState,b:StudioState)=>contentChanged(a,b)||a.tool!==b.tool||a.snap!==b.snap||a.guideMode!==b.guideMode||a.spatialEditor!==b.spatialEditor||a.planarView!==b.planarView||a.planarPaint!==b.planarPaint

function visibleSelection(doc: SigilDoc, ids: string[], showGuides: boolean): string[] {
  if (showGuides) return ids
  const visible = new Set([...(doc.spatial?.objects??[]),...doc.shapes].filter(s => !s.guide).map(s => s.id))
  return ids.filter(id => visible.has(id))
}

export const nextDesignName = () => t('studio.defaultName', { n: game.state.designOrder.length + 1 })

export const useStudio = create<StudioState>((set, get) => ({
  planarPaint: defaultPaintEditor(), paintRetry: 0,
  canvasEpoch:0,solveEnabled: true, solveReady: false,
  name: '',
  doc: emptyDoc(),
  savedJson: JSON.stringify(emptyDoc()),
  savedName: '',
  undo: [],
  redo: [],
  selection: [],
  tool: 'tri',
  rotationPhase: 'select',
  starVariant: { n: 5, k: 2 },
  curveVariant: { rose: { n: 6 }, cycloid: { n: 3 }, spiral: { q: 6, w: 1 } },
  subDid: 0,
  symN: 1,
  snap: true,
  guideMode: false,
  showGuides: true,
  locateCore(id) { set(s => ({ coreTarget: { id, nonce: (s.coreTarget?.nonce ?? 0) + 1 } })) },
  setGuideVisibility(visible) {
    set(s => ({ showGuides: visible, selection: visibleSelection(s.doc, s.selection, visible), hoverShape: undefined, preview: undefined }))
  },
  showLabels: false,
  labelsPinned: false,
  fitSelection: 0,
  hints: [],
  load(designId, opts = {}) {
    cancelLiveSave()
    dragBase = undefined
    if (draftOwner !== game.state) { dimensionBuffers.clear(); studioLoaded=false; draftOwner=game.state }
    const current = get(), dimension = opts.dimension ?? (designId ? game.state.designs[designId]?.doc.dimension ?? 2 : opts.resume ? game.state.studioDraft?.doc.dimension ?? 2 : current.doc.dimension ?? 2)
    if (studioLoaded) {dimensionBuffers.set(current.doc.dimension??2,{...current});game.state.studioDrafts={...game.state.studioDrafts,[String(current.doc.dimension??2)]:{designId:current.designId,name:current.name,doc:current.doc,trial:current.trial,solveEnabled:current.solveEnabled,editor:{tool:current.tool,selection:current.selection,snap:current.snap,guideMode:current.guideMode,spatial:current.spatialEditor,planarView:current.planarView,planarPaint:current.planarPaint}}}}
    const dim = dimension === 3 && game.hasResearch('r.dimension.entry') ? 3 : dimension
    const stored = opts.dimension !== undefined ? game.state.studioDrafts?.[String(dim) as '2'|'3']
      : designId ? Object.values(game.state.studioDrafts??{}).find(d=>d?.designId===designId) ?? game.state.studioDraft : game.state.studioDraft
    const draft = stored && (opts.resume || opts.dimension!==undefined || (designId !== undefined && stored.designId === designId)) ? stored : undefined
    const buffer=opts.dimension!==undefined?dimensionBuffers.get(dim):undefined
    if(buffer){studioLoaded=true;set({...buffer,solveReady:false,canvasEpoch:(current.canvasEpoch??0)+1});saveDraftNow();return}
    const id = draft ? draft.designId : designId
    const openingPaint = !!id && current.paintOpenDesign===id
    const d = id ? game.state.designs[id] : undefined
    const savedDoc = d ? cloneDoc(d.doc) : dim===3 ? emptySpatialDoc() : emptyDoc()
    const doc = draft ? cloneDoc(draft.doc) : savedDoc
    const requestedTool = openingPaint ? 'paint' : draft?.editor?.tool ?? (d ? 'select' : 'tri')
    const tool = requestedTool === 'paint' && !game.isUnlocked('tool', 'paint') ? 'select' : requestedTool
    studioLoaded = true
    set({
      canvasEpoch:(current.canvasEpoch??0)+1,
      planarPaint: openingPaint?{...defaultPaintEditor(),color:current.planarPaint.color,strength:current.planarPaint.strength}:{...defaultPaintEditor(), ...draft?.editor?.planarPaint}, paintStatus: undefined,
      paintOpenDesign:undefined,paintReturn:current.paintReturn?.childId===id?current.paintReturn:undefined,
      solveEnabled: draft?.solveEnabled ?? !d?.unresolved, solveReady: false,
      designId: d?.id, name: draft?.name ?? d?.name ?? nextDesignName(), doc, savedDoc, savedJson: JSON.stringify(savedDoc), savedName: d?.name ?? '',
      trial: draft ? draft.trial : opts.resume ? undefined : get().trial,
      undo: [], redo: [], commandMenu: undefined, preview: undefined, focusRule: undefined, focusShapes: undefined, changeFocus: undefined, coreHover: undefined, coreTarget: undefined, hints: [], hoverShape: undefined,
      tool,snap:draft?.editor?.snap??true,guideMode:draft?.editor?.guideMode??false,selection:draft?.editor?.selection??[],spatialEditor:draft?.editor?.spatial,planarView:draft?.editor?.planarView, rotationPhase: 'select', rotationCenter: undefined, rotationCandidate: undefined,
    })
    if (!opts.resume) saveDraftNow()
  },
  commit(doc, select) {
    if (!studioLoaded) get().load(undefined, { resume: true })
    const base = dragBase ?? get().doc
    dragBase = undefined
    if(!archivedEditAllowed(base,doc))return
    const shared = shareDoc(base, doc)
    const selected = select ? visibleSelection(shared, select, get().showGuides) : undefined
    if (shared === base) {
      set({ doc: base, ...(selected ? { selection: selected } : {}) })
      if (liveSaveTimer !== undefined && liveSaveContent) saveDraftNow()
      return
    }
    set(s => ({ doc: shared, undo: history(s.undo, base), redo: [], preview: undefined, ...(selected ? { selection: selected } : {}) }))
    saveDraftNow()
  },
  live(doc, persist = false) {
    if (!studioLoaded) get().load(undefined, { resume: true })
    const before = get()
    if(!archivedEditAllowed(before.doc,doc))return
    set(s => ({ doc: shareDoc(s.doc, doc) }))
    if (persist && get().doc !== before.doc) scheduleLiveSave(true)
  },
  snapshot() { dragBase = get().doc },
  undoAct() {
    const s = get()
    const prev = s.undo[s.undo.length - 1]
    if (!prev) return
    dragBase = undefined
    set({ doc: prev, undo: s.undo.slice(0, -1), redo: history(s.redo, s.doc), selection: s.selection.filter(id => [...prev.shapes,...(prev.spatial?.objects??[])].some(x => x.id === id)), preview: undefined })
    saveDraftNow()
    guideFact('undo')
  },
  redoAct() {
    const s = get()
    const nx = s.redo[s.redo.length - 1]
    if (!nx) return
    dragBase = undefined
    set({ doc: nx, redo: s.redo.slice(0, -1), undo: history(s.undo, s.doc), selection: s.selection.filter(id => [...nx.shapes,...(nx.spatial?.objects??[])].some(x => x.id === id)), preview: undefined })
    saveDraftNow()
  },
  select(ids) { set(s => ({ selection: visibleSelection(s.doc, ids, s.showGuides), coreTarget: undefined })) },
  setTool(tool) {
    if (tool === 'paint' && !game.isUnlocked('tool', 'paint')) return
    const s = get()
    set({ tool, preview: undefined, showLabels: false, rotationCandidate: undefined,
      ...(tool === 'rotate' ? { rotationPhase: s.selection.length ? 'turn' : 'select', rotationCenter: s.rotationCenter ?? shapesFrame(s.doc, s.selection, 1e-6)?.c }
        : tool !== 'select' && tool !== 'ink' && tool !== 'paint' ? { selection: [] } : {}) })
  },
  confirmRotation() {
    const s = get()
    if (s.tool !== 'rotate' || !s.selection.length) return
    if (s.rotationPhase === 'center' && !s.rotationCandidate) return
    set({ rotationPhase: 'turn', rotationCenter: s.rotationPhase === 'center' ? s.rotationCandidate : s.rotationCenter ?? shapesFrame(s.doc, s.selection, 1e-6)?.c, rotationCandidate: undefined })
  },
  chooseRotationCenter() {
    if (!get().selection.length || get().rotationPhase === 'select') return
    set({ rotationPhase: 'center', rotationCandidate: undefined })
  },
  resetRotationCenter() {
    const s = get()
    set({ rotationCenter: shapesFrame(s.doc, s.selection, 1e-6)?.c, rotationCandidate: undefined, rotationPhase: s.selection.length ? 'turn' : 'select' })
  },
  backRotation() {
    const s = get()
    if (s.rotationPhase === 'center') set({ rotationPhase: 'turn', rotationCandidate: undefined })
    else if (s.rotationPhase === 'turn') set({ rotationPhase: 'select' })
    else s.setTool('select')
  },
  set(p) {
    if (!studioLoaded && ('name' in p || 'doc' in p || 'trial' in p || 'solveEnabled' in p)) get().load(undefined, { resume: true })
    const before = get()
    set(p)
    if (draftChanged(before, get())) {if(contentChanged(before,get()))saveDraftNow();else scheduleLiveSave()}
  },
  markSaved(designId, name) {
    set(s => {
      const before = (s.savedDoc ?? JSON.parse(s.savedJson) as SigilDoc).ins?.text ?? ''
      const now = s.doc.ins?.text ?? ''
      const doc = game.state.designs[designId]?.doc ?? s.doc
      return { designId, name, doc, savedName: name, savedDoc: doc, savedJson: JSON.stringify(doc), ...(now && now !== before ? { insRite: Date.now() } : {}) }
    })
    saveDraftNow()
  },
}))

/** Editor controls follow edits, not canvas hover, hint or discovery overlays. */
export function useEditorState() {
  return useStudio(useShallow(s => {
    const { focusRule, focusShapes, changeFocus, coreHover, coreTarget, hoverShape, hints, reveal, ...editor } = s
    return editor
  }))
}

// Persist both content and lightweight editing preferences; never transient previews or undo history.
// Live gestures update this snapshot in memory; commits flush once at the end of the operation.
const offDraft = useStudio.subscribe((s, prev) => {
  if (s.doc !== prev.doc || s.solveEnabled !== prev.solveEnabled) {
    useStudio.setState({ solveReady: false, ...(s.solveEnabled ? {} : { hints: [], reveal: undefined, focusRule: undefined, focusShapes: undefined, coreHover: undefined, coreTarget: undefined }) })
  }
  // A new selection invalidates its pivot; commits with the same ids keep it.
  if (s.selection !== prev.selection && s.selection.join('|') !== prev.selection.join('|')) {
    useStudio.setState({ rotationCenter: undefined, rotationCandidate: undefined, rotationPhase: 'select' })
  }
  if (!studioLoaded || !draftChanged(s, prev)) return
  game.state.studioDraft = { designId: s.designId, name: s.name, doc: s.doc, trial: s.trial, solveEnabled: s.solveEnabled,editor:{tool:s.tool,selection:s.selection,snap:s.snap,guideMode:s.guideMode,spatial:s.spatialEditor,planarView:s.planarView,planarPaint:s.planarPaint} }
  game.state.studioDrafts={...game.state.studioDrafts,[String(s.doc.dimension??2)]:game.state.studioDraft}
  if(!contentChanged(s,prev))scheduleLiveSave()
})
if (game.state.studioDraft) useStudio.getState().load(undefined, { resume: true })
const offReplace = onGameReplaced(() => useStudio.getState().load(undefined, { resume: true }))
if (import.meta.hot) import.meta.hot.dispose(() => { cancelLiveSave(); offDraft(); offReplace() })

export const isDirty = (s: { doc: SigilDoc; savedDoc?: SigilDoc; savedJson: string; designId?: string; name: string; savedName: string }) =>
  (s.savedDoc ? !sameDoc(s.doc, s.savedDoc) : JSON.stringify(s.doc) !== s.savedJson) || (!!s.designId && !!s.name.trim() && s.name.trim() !== s.savedName)
