import { create } from 'zustand'
import type { ResonanceHint } from '../../core/sigil/resonance'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'
import { cloneDoc } from '../../core/sigil/ops'
import { game } from '../runtime'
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
  load(designId?: string): void
  commit(doc: SigilDoc, select?: string[]): void
  /** Replace without recording undo (live drags). Call `snapshot()` before the drag. */
  live(doc: SigilDoc): void
  snapshot(): void
  undoAct(): void
  redoAct(): void
  select(ids: string[]): void
  setTool(tool: string): void
  set(p: Partial<StudioState>): void
  markSaved(designId: string, name: string): void
}

const MAX_UNDO = 120
let dragBase: SigilDoc | undefined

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
  load(designId) {
    const d = designId ? game.state.designs[designId] : undefined
    const doc = d ? cloneDoc(d.doc) : emptyDoc()
    set({
      designId: d?.id, name: d?.name ?? nextDesignName(), doc, savedJson: JSON.stringify(doc), savedName: d?.name ?? '',
      undo: [], redo: [], selection: [], preview: undefined, focusRule: undefined, focusShapes: undefined, hints: [], hoverShape: undefined,
      tool: d ? 'select' : 'tri',
    })
  },
  commit(doc, select) {
    const base = dragBase ?? get().doc
    dragBase = undefined
    if (JSON.stringify(base) === JSON.stringify(doc)) { set({ doc, ...(select ? { selection: select } : {}) }); return }
    set(s => ({ doc, undo: [...s.undo.slice(-MAX_UNDO), base], redo: [], preview: undefined, ...(select ? { selection: select } : {}) }))
  },
  live(doc) { set({ doc }) },
  snapshot() { dragBase = get().doc },
  undoAct() {
    const s = get()
    const prev = s.undo[s.undo.length - 1]
    if (!prev) return
    set({ doc: prev, undo: s.undo.slice(0, -1), redo: [...s.redo, s.doc], selection: s.selection.filter(id => prev.shapes.some(x => x.id === id)), preview: undefined })
    guideFact('undo')
  },
  redoAct() {
    const s = get()
    const nx = s.redo[s.redo.length - 1]
    if (!nx) return
    set({ doc: nx, redo: s.redo.slice(0, -1), undo: [...s.undo, s.doc], selection: s.selection.filter(id => nx.shapes.some(x => x.id === id)), preview: undefined })
  },
  select(ids) { set({ selection: ids }) },
  setTool(tool) { set({ tool, preview: undefined, ...(tool !== 'select' ? { selection: [] } : {}) }) },
  set(p) { set(p) },
  markSaved(designId, name) {
    set(s => {
      const before = (JSON.parse(s.savedJson) as SigilDoc).ins?.text ?? ''
      const now = s.doc.ins?.text ?? ''
      return { designId, name, savedName: name, savedJson: JSON.stringify(s.doc), ...(now && now !== before ? { insRite: Date.now() } : {}) }
    })
  },
}))

export const isDirty = (s: { doc: SigilDoc; savedJson: string; designId?: string; name: string; savedName: string }) =>
  JSON.stringify(s.doc) !== s.savedJson || (!!s.designId && !!s.name.trim() && s.name.trim() !== s.savedName)
