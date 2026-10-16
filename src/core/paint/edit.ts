import type { ElementId, SigilDoc } from '../sigil/types'
import { isSpatial } from '../spatial/types'
import { paintInterval } from './profile'
import type { PaintContext } from './types'
import { overpaintIntervals } from './overpaint'
import { assertPaintEdit } from './progression'

export const BOUNDARY_PAINT_ID = '$boundary'
/** Both editors and automation use this transaction. Importing a future work never grants editing rights. */
export function editPaint(doc: SigilDoc, ids: readonly string[], ctx: PaintContext | undefined,
  change: { color?: ElementId; strength?: number; from?: number; to?: number }): SigilDoc {
  if (!ctx || change.color && !ctx.colors.includes(change.color)) throw new Error('coating.locked')
  if (ctx.tools) assertPaintEdit(ctx, (change.from ?? 0) === 0 && (change.to ?? 1) === 1 ? 'stroke' : 'section', change.color)
  const from = change.from ?? 0, to = change.to ?? 1, strength = change.strength ?? 1
  const selection = new Set(ids)
  const surface = isSpatial(doc) && (selection.has(BOUNDARY_PAINT_ID)
    || doc.spatial.objects.some(o => selection.has(o.id) && ['sphere', 'reference'].includes(o.kind)))
  if (surface && (from !== 0 || to !== 1)) throw new Error('coating.surface')
  // Validate before constructing the physical mask, including a clear operation.
  paintInterval(undefined,from,to,change.color,strength)
  const peers=overpaintIntervals(doc,selection,from,to)
  const bands = (old: Parameters<typeof paintInterval>[0],id:string) => {
    let next=[...old??[]]
    for(const [lo,hi]of peers.get(id)??(selection.has(id)?[[from,to]]:[]))next=paintInterval(next,lo,hi,change.color,strength)
    return next
  }
  return { ...doc, ...(selection.has(BOUNDARY_PAINT_ID) ? { paint: { version: 1 as const, bands: bands(doc.paint?.bands,BOUNDARY_PAINT_ID) } } : {}),
    shapes: doc.shapes.map(s => selection.has(s.id)||peers.has(s.id) ? { ...s, paint: bands(s.paint,s.id) } : s),
    ...(isSpatial(doc) ? { spatial: { ...doc.spatial, objects: doc.spatial.objects.map(o =>
      (selection.has(o.id)||peers.has(o.id)) && ['sphere', 'circle', 'segment', 'solid', 'planar', 'reference'].includes(o.kind)
        ? { ...o, paint: bands(o.paint,o.id) } : o) } } : {}) }
}
