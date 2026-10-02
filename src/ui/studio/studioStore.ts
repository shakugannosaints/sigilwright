import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { ResonanceHint } from '../../core/sigil/resonance'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'
import { cloneDoc, sameDoc, shareDoc } from '../../core/sigil/ops'
import { game, onGameReplaced, saveNow } from '../runtime'
import { t } from '../../i18n'
import { guideFact } from '../guide/facts'

export interface Preview {
  doc: SigilDoc
  ids: string[]
}

interface StudioState {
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
  starVariant: { n: number; k: number }
  /** Per-tool variant for curve primitives (rose petals, cycloid cusps, spiral turns / winding). */
  curveVariant: Record<string, Record<string, number>>
  /** Design number embedded by the sub-sigil tool. */
  subDid: number
  symN: number
  snap: boolean
  guideMode: boolean
  focusRule?: string
  /** Shapes highlighted from the resonance list. */
  focusShapes?: string[]
  /** Near-miss relations of the current document. */
  hints: ResonanceHint[]
  hoverShape?: string
  /** One-shot trace of freshly discovered rules / named sigils. */
  reveal?: import('./reveal').Reveal
  preview?: Preview
  showLabels: boolean
  /** Replays the ring-inscription rite (set when a changed inscription is saved). */
  insRite?: number
  /** Active trial: the design is analysed and scored under its constraints. */
  trial?: string
  /** Explicitly open a design / new canvas; resume restores the persisted working draft. */
  load(designId?: string, opts?: { resume?: boolean }): void
  commit(doc: SigilDoc, select?: string[]): void
  /** Replace without recording undo (live drags). Call `snapshot()` before the drag. */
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
const history = (docs: SigilDoc[], latest: SigilDoc): SigilDoc[] => {
  const out: SigilDoc[] = [latest]
  let shapes = latest.shapes.length
  for (let i = docs.length - 1; i >= 0 && out.length < MAX_UNDO; i--) {
    if (shapes + docs[i].shapes.length > HISTORY_SHAPES) break
    out.push(docs[i]); shapes += docs[i].shapes.length
  }
  return out.reverse()
}
let dragBase: SigilDoc | undefined
let studioLoaded = false

const draftChanged = (a: StudioState, b: StudioState) =>
  a.doc !== b.doc || a.name !== b.name || a.designId !== b.designId || a.trial !== b.trial

export const nextDesignName = () => t('studio.defaultName', { n: game.state.designOrder.length + 1 })

export const useStudio = create<StudioState>((set, get) => ({
  name: '',
  doc: emptyDoc(),
  savedJson: JSON.stringify(emptyDoc()),
  savedName: '',
  undo: [],
  redo: [],
  selection: [],
  tool: 'tri',
  starVariant: { n: 5, k: 2 },
  curveVariant: { rose: { n: 6 }, cycloid: { n: 3 }, spiral: { q: 6, w: 1 } },
  subDid: 0,
  symN: 1,
  snap: true,
  guideMode: false,
  showLabels: false,
  hints: [],
  load(designId, opts = {}) {
    dragBase = undefined
    const stored = game.state.studioDraft
    const draft = stored && (opts.resume || (designId !== undefined && stored.designId === designId)) ? stored : undefined
    const id = draft ? draft.designId : designId
    const d = id ? game.state.designs[id] : undefined
    const savedDoc = d ? cloneDoc(d.doc) : emptyDoc()
    const doc = draft ? cloneDoc(draft.doc) : savedDoc
    studioLoaded = true
    set({
      designId: d?.id, name: draft?.name ?? d?.name ?? nextDesignName(), doc, savedDoc, savedJson: JSON.stringify(savedDoc), savedName: d?.name ?? '',
      trial: draft ? draft.trial : opts.resume ? undefined : get().trial,
      undo: [], redo: [], selection: [], preview: undefined, focusRule: undefined, focusShapes: undefined, hints: [], hoverShape: undefined,
      tool: d ? 'select' : 'tri',
    })
    if (!opts.resume) saveNow()
  },
  commit(doc, select) {
    if (!studioLoaded) get().load(undefined, { resume: true })
    const base = dragBase ?? get().doc
    dragBase = undefined
    const shared = shareDoc(base, doc)
    if (shared === base) { set({ doc: base, ...(select ? { selection: select } : {}) }); return }
    set(s => ({ doc: shared, undo: history(s.undo, base), redo: [], preview: undefined, ...(select ? { selection: select } : {}) }))
    saveNow()
  },
  live(doc, persist = false) {
    if (!studioLoaded) get().load(undefined, { resume: true })
    const before = get()
    set(s => ({ doc: shareDoc(s.doc, doc) }))
    if (persist && get().doc !== before.doc) saveNow()
  },
  snapshot() { dragBase = get().doc },
  undoAct() {
    const s = get()
    const prev = s.undo[s.undo.length - 1]
    if (!prev) return
    dragBase = undefined
    set({ doc: prev, undo: s.undo.slice(0, -1), redo: history(s.redo, s.doc), selection: s.selection.filter(id => prev.shapes.some(x => x.id === id)), preview: undefined })
    saveNow()
    guideFact('undo')
  },
  redoAct() {
    const s = get()
    const nx = s.redo[s.redo.length - 1]
    if (!nx) return
    dragBase = undefined
    set({ doc: nx, redo: s.redo.slice(0, -1), undo: history(s.undo, s.doc), selection: s.selection.filter(id => nx.shapes.some(x => x.id === id)), preview: undefined })
    saveNow()
  },
  select(ids) { set({ selection: ids }) },
  setTool(tool) { set({ tool, preview: undefined, ...(tool !== 'select' ? { selection: [] } : {}) }) },
  set(p) {
    if (!studioLoaded && ('name' in p || 'doc' in p || 'trial' in p)) get().load(undefined, { resume: true })
    const before = get()
    set(p)
    if (draftChanged(before, get())) saveNow()
  },
  markSaved(designId, name) {
    set(s => {
      const before = (s.savedDoc ?? JSON.parse(s.savedJson) as SigilDoc).ins?.text ?? ''
      const now = s.doc.ins?.text ?? ''
      return { designId, name, savedName: name, savedDoc: s.doc, savedJson: JSON.stringify(s.doc), ...(now && now !== before ? { insRite: Date.now() } : {}) }
    })
    saveNow()
  },
}))

/** Editor controls follow edits, not canvas hover, hint or discovery overlays. */
export function useEditorState() {
  return useStudio(useShallow(s => {
    const { focusRule, focusShapes, hoverShape, hints, reveal, ...editor } = s
    return editor
  }))
}

// Mirror only persisted content, not selection, previews, tool state, or undo history.
// Live gestures update this snapshot in memory; commits flush once at the end of the operation.
const offDraft = useStudio.subscribe((s, prev) => {
  if (!studioLoaded || !draftChanged(s, prev)) return
  game.state.studioDraft = { designId: s.designId, name: s.name, doc: s.doc, trial: s.trial }
})
if (game.state.studioDraft) useStudio.getState().load(undefined, { resume: true })
const offReplace = onGameReplaced(() => useStudio.getState().load(undefined, { resume: true }))
if (import.meta.hot) import.meta.hot.dispose(() => { offDraft(); offReplace() })

export const isDirty = (s: { doc: SigilDoc; savedDoc?: SigilDoc; savedJson: string; designId?: string; name: string; savedName: string }) =>
  (s.savedDoc ? !sameDoc(s.doc, s.savedDoc) : JSON.stringify(s.doc) !== s.savedJson) || (!!s.designId && !!s.name.trim() && s.name.trim() !== s.savedName)
