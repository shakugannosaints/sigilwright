import { useMemo } from 'react'
import { R } from '../../core/registry'
import { applyConstruct, cleanOverlaps, clearGuides, detachShapes, placeShape, setGuide, shapesFrame, transformShapes } from '../../core/sigil/ops'
import { outlineFromSegments, selectedShapes } from '../../core/sigil/outline'
import { xfReflect, xfRotate, xfScale } from '../../core/sigil/xf'
import type { Params, SigilDoc } from '../../core/sigil/types'
import type { V2 } from '../../core/math/vec'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useStudio } from './studioStore'
import { sfx } from '../audio/sfx'

export const EDIT_ACTIONS = [
  { id: 'flipX', key: 'X', label: 'keys.s.flipX', selection: true },
  { id: 'flipY', key: 'Shift X', label: 'keys.s.flipY', selection: true },
  { id: 'turnLeft', key: '[', label: 'keys.s.turnLeft', selection: true, repeat: true },
  { id: 'turnRight', key: ']', label: 'keys.s.turnRight', selection: true, repeat: true },
  { id: 'scaleDown', key: '-', label: 'keys.s.scaleDown', selection: true, repeat: true },
  { id: 'scaleUp', key: '=', label: 'keys.s.scaleUp', selection: true, repeat: true },
  { id: 'guideMode', key: 'B', label: 'studio.tool.guideMode' },
  { id: 'guideSelection', key: 'Shift B', label: 'studio.act.guide', selection: true },
  { id: 'snap', key: 'S', label: 'studio.tool.snap' },
  { id: 'clearGuides', key: 'J', label: 'studio.tool.clearGuides' },
  { id: 'clean', key: 'Shift J', label: 'studio.cleanup.help' },
  { id: 'detach', key: 'D', label: 'studio.act.detach', selection: true },
  { id: 'labels', key: 'U', label: 'keys.s.pinLabels' },
] as const
export type EditAction = typeof EDIT_ACTIONS[number]['id']
export const actionKey = (id: EditAction) => EDIT_ACTIONS.find(a => a.id === id)!.key

export function editActionFor(e: { key: string; code?: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): EditAction | undefined {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const key = e.code === 'BracketLeft' ? '[' : e.code === 'BracketRight' ? ']' : e.code === 'Equal' ? '=' : e.key.toLowerCase()
  if (key === '[') return 'turnLeft'
  if (key === ']') return 'turnRight'
  if (key === '=' || key === '+') return 'scaleUp'
  if (key === '-') return 'scaleDown'
  return EDIT_ACTIONS.find(a => a.key.toLowerCase() === `${e.shiftKey ? 'shift ' : ''}${key}`)?.id
}

export const editingText = (target: EventTarget | null) => target instanceof HTMLElement &&
  (!!target.closest('input, textarea, select') || target.isContentEditable || !!target.closest('[contenteditable="true"]'))

/** Buttons and keyboard use the same geometry, guide, binding and cleanup operations. */
export function editDocument(doc: SigilDoc, ids: string[], action: EditAction, fine = false, pivot?: V2): SigilDoc {
  if (action === 'clearGuides') return clearGuides(doc)
  if (action === 'clean') return cleanOverlaps(doc).doc
  if (!ids.length) return doc
  if (action === 'detach') return detachShapes(doc, ids)
  if (action === 'guideSelection') return setGuide(doc, ids, !doc.shapes.filter(s => ids.includes(s.id)).every(s => s.guide))
  const f = shapesFrame(doc, ids, 1e-6)
  if (!f) return doc
  const c = pivot ?? f.c
  const xf = action === 'flipX' ? xfReflect(Math.PI / 2, c) : action === 'flipY' ? xfReflect(0, c)
    : action === 'turnLeft' || action === 'turnRight' ? xfRotate((action === 'turnLeft' ? 1 : -1) * (fine ? 1 : 15) * Math.PI / 180, c)
    : action === 'scaleDown' || action === 'scaleUp' ? xfScale(action === 'scaleDown' ? 1 / 1.1 : 1.1, c) : undefined
  return xf ? transformShapes(doc, ids, xf) : doc
}
// Keep the chosen pivot through consecutive transforms. Recomputing the bounding
// box after each rotation makes opposite rotations drift on asymmetric outlines.
let transformPivot: { doc: SigilDoc; ids: string; c: V2 } | undefined
const offSelection = useStudio.subscribe((state, previous) => { if (state.selection !== previous.selection) transformPivot = undefined })
if (import.meta.hot) import.meta.hot.dispose(offSelection)
export function finishLiveEdit() {
  const st = useStudio.getState(), pivot = transformPivot?.doc === st.doc ? transformPivot : undefined
  st.commit(st.doc, st.selection)
  if (pivot) transformPivot = { ...pivot, doc: useStudio.getState().doc }
}

export function runEditAction(action: EditAction, fine = false, live = false) {
  const st = useStudio.getState()
  const turning = action === 'turnLeft' || action === 'turnRight'
  if (turning && st.tool === 'rotate' && st.rotationPhase !== 'turn') return
  if (action === 'guideMode') { st.set({ guideMode: !st.guideMode }); sfx('toggle'); return }
  if (action === 'snap') { st.set({ snap: !st.snap }); sfx('toggle'); return }
  if (action === 'labels') { st.set({ labelsPinned: !st.labelsPinned }); return }
  if (action === 'clean') {
    const result = cleanOverlaps(st.doc)
    st.commit(result.doc, [...new Set(st.selection.map(id => result.replacements.get(id) ?? id))])
    st.set({ focusShapes: undefined, hoverShape: undefined }); return
  }
  const transforming = ['flipX', 'flipY', 'turnLeft', 'turnRight', 'scaleDown', 'scaleUp'].includes(action)
  const ids = st.selection.join('|')
  const c = turning && st.tool === 'rotate' ? st.rotationCenter : transforming ? transformPivot?.doc === st.doc && transformPivot.ids === ids ? transformPivot.c : shapesFrame(st.doc, st.selection, 1e-6)?.c : undefined
  const doc = editDocument(st.doc, st.selection, action, fine, c)
  if (doc === st.doc) return
  if (live) st.live(doc, true)
  else st.commit(doc, st.selection.filter(id => doc.shapes.some(s => s.id === id)))
  transformPivot = transforming && c && st.tool !== 'rotate' ? { doc: useStudio.getState().doc, ids, c } : undefined
}

export interface ConstructVariant { key: string; label: string; icon?: string; opts: Params; unlock?: () => boolean }
/** Fixed trials count editable non-guide sources, before any overlap folding. */
export function canPlaceInTrial(doc: SigilDoc, trial: string | undefined, prim: string, count = 1): boolean {
  if (!trial || !count) return true
  const def = R.trials.get(trial)
  if (def?.prims && !def.prims.includes(prim)) return false
  return def?.maxShapes === undefined || doc.shapes.filter(s => !s.guide).length + count <= def.maxShapes
}

export const CONSTRUCT_VARIANTS: Record<string, ConstructVariant[]> = {
  inscribe: [
    { key: '3', label: '△', icon: 'tri', opts: { sides: 3 } },
    { key: '4', label: '□', icon: 'square', opts: { sides: 4, rot: Math.PI / 4 }, unlock: () => game.isUnlocked('prim', 'square') },
    { key: '6', label: '⬡', icon: 'hex', opts: { sides: 6 }, unlock: () => game.isUnlocked('prim', 'hex') },
  ],
  rotate: [2, 3, 4, 5, 6, 7, 8].map(n => ({ key: String(n), label: `×${n}`, opts: { n } })),
  mirror: [
    { key: 'v', label: '│', opts: { axis: Math.PI / 2 } },
    { key: 'h', label: '─', opts: { axis: 0 } },
  ],
  ring: [1.2, 1.5, 2].map(f => ({ key: String(f), label: String(f), opts: { f } })),
}
function outlineAvailable(shape: NonNullable<ReturnType<typeof outlineFromSegments>>, doc: SigilDoc, trial?: string) {
  return !shape.existing && game.isUnlocked('prim', 'segment') && game.isUnlocked('prim', shape.prim) &&
    canPlaceInTrial(doc, trial, shape.prim)
}

/** Multi-source outlines are independent snapshots, not single-source construction bindings. */
export function useAvailableConstructs(doc: SigilDoc, ids: string[] | undefined, trial?: string) {
  const { shapes, outline } = useMemo(() => {
    if (!ids?.length) return { shapes: [], outline: undefined }
    const shapes = selectedShapes(doc, ids)
    return { shapes, outline: outlineFromSegments(doc, shapes) }
  }, [doc, ids])
  const constructs = shapes.length
    ? R.constructs.all().filter(c => game.isUnlocked('construct', c.id) && shapes.some(s => c.accepts(s, R.primitives.must(s.prim).family)))
      .map(c => ({ id: c.id, name: t(c.nameKey), icon: c.icon }))
    : []
  if (outline && outlineAvailable(outline, doc, trial))
    constructs.push({ id: 'outline', name: `${t('construct.outline')} · ${t(`prim.${outline.prim}`)}`, icon: outline.prim })
  return { shapes, constructs }
}

export function constructSelection(doc: SigilDoc, ids: string[], construct: string, opts: Params, trial?: string) {
  let d = doc
  const made: string[] = []
  if (construct === 'outline') {
    const shape = outlineFromSegments(doc, selectedShapes(doc, ids))
    return shape && outlineAvailable(shape, doc, trial) ? placeShape(doc, shape.prim, shape.p) : { doc, ids: made }
  }
  if (!game.isUnlocked('construct', construct)) return { doc, ids: made }
  if (construct === 'inscribe' && !game.isUnlocked('prim', opts.sides === 4 ? 'square' : opts.sides === 6 ? 'hex' : 'tri')) return { doc, ids: made }
  for (const id of ids) {
    const src = d.shapes.find(s => s.id === id), def = R.constructs.get(construct)
    if (!src || !def?.accepts(src, R.primitives.must(src.prim).family)) continue
    const result = applyConstruct(d, id, construct, opts)
    d = result.doc; made.push(...result.ids)
  }
  return { doc: d, ids: made }
}
