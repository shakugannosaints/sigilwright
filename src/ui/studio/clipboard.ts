import { create } from 'zustand'
import { R } from '../../core/registry'
import { deleteShapes, insertShapes } from '../../core/sigil/ops'
import type { ShapeDef, SigilDoc } from '../../core/sigil/types'
import { xfTranslate } from '../../core/sigil/xf'
import { game } from '../runtime'
import { sfx } from '../audio/sfx'
import { useStudio } from './studioStore'

/**
 * Studio clipboard: copy / cut / paste shapes across designs, and insert a whole saved design.
 * Copies keep the construction links among themselves, so a pasted symmetry group stays editable as one.
 */
let clip: ShapeDef[] = []
let clipDoc: SigilDoc | undefined
const OFFSET = 0.06

/** Reactive clipboard size for menus. */
export const useClip = create(() => ({ n: 0 }))
export const hasClip = (): boolean => clip.length > 0

/** The selected shapes in document order (sources before the shapes derived from them). */
function selected(doc: SigilDoc, ids: string[]): ShapeDef[] {
  const set = new Set(ids)
  return doc.shapes.filter(s => set.has(s.id)).map(s => ({ ...s, p: { ...s.p }, bind: s.bind ? { ...s.bind, args: { ...s.bind.args } } : undefined }))
}

/** Primitives available to the player right now (shapes of other primitives are left out of an insert). */
const usable = (shapes: readonly ShapeDef[]) => shapes.filter(s => game.isUnlocked('prim', s.prim))

export function copySelection(): number {
  const s = useStudio.getState()
  if (!s.selection.length) return 0
  clip = selected(s.doc, s.selection)
  clipDoc = s.doc
  useClip.setState({ n: clip.length })
  sfx('tap')
  return clip.length
}

export function cutSelection(): number {
  const s = useStudio.getState()
  const n = copySelection()
  if (n) s.commit(deleteShapes(s.doc, s.selection), [])
  return n
}

/** True when every shape of `shapes` already sits exactly on a shape of `doc`. */
function overlaps(doc: SigilDoc, shapes: readonly ShapeDef[], d: number): boolean {
  const xf = xfTranslate({ x: d, y: -d })
  return shapes.length > 0 && shapes.every(c => {
    const def = R.primitives.must(c.prim)
    const p = d ? def.transform(c.p, xf) : c.p
    return doc.shapes.some(s => s.prim === c.prim && def.same(s.p, p, 1e-6))
  })
}

/** Place shapes into the open design and select them. Lands in place, stepping aside from an identical copy. */
function place(shapes: readonly ShapeDef[], source?: SigilDoc): number {
  const s = useStudio.getState()
  const list = usable(shapes)
  if (!list.length) return 0
  let k = 0
  while (k < 24 && overlaps(s.doc, list, k * OFFSET)) k++
  const r = insertShapes(s.doc, list, k ? xfTranslate({ x: k * OFFSET, y: -k * OFFSET }) : undefined, source)
  s.setTool('select')
  s.commit(r.doc, r.ids)
  sfx('place', { tone: 2 })
  return r.ids.length
}

export function pasteClip(): number {
  return place(clip, clipDoc)
}

/** Saved designs that can be inserted into the open one. */
export function insertable(selfId?: string): { id: string; name: string; doc: SigilDoc }[] {
  return game.state.designOrder
    .filter(id => id !== selfId && game.state.designs[id]?.doc.shapes.length)
    .map(id => ({ id, name: game.state.designs[id].name, doc: game.state.designs[id].doc }))
}

/** Insert every shape of a saved design, as ordinary editable shapes, at their original place. */
export function insertDesign(id: string): number {
  const d = game.state.designs[id]
  return d ? place(d.doc.shapes, d.doc) : 0
}

