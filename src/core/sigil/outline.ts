import { contour, INK_EPS, sameContour } from '../geometry/contour'
import { polygonFacts, regularPolygonKind } from '../geometry/facts'
import { straightSpans } from '../geometry/straight'
import { R } from '../registry'
import type { Params, ShapeDef, SigilDoc } from './types'

export function selectedShapes(doc: SigilDoc, ids: string[]): ShapeDef[] {
  const selected = new Set(ids), shapes = doc.shapes.filter(s => selected.has(s.id))
  return shapes.length === selected.size ? shapes : []
}

/** Use the entire selection as one boundary. Guides are valid construction
 * inputs. No search for sub-polygons, inferred intersections or missing edges. */
export function outlineFromSegments(doc: SigilDoc, shapes: ShapeDef[]): { prim: string; p: Params; existing?: ShapeDef } | undefined {
  if (shapes.length < 3 || shapes.some(s => s.prim !== 'segment')) return
  const segment = R.primitives.must('segment')
  const lines = shapes.map(({ id, prim, p }) => ({ id, prim, geom: segment.geom(p) }))
  const spans = straightSpans(lines, 6)
  if (spans.length < 3 || spans.length > 6) return
  const curves = lines.flatMap(s => s.geom.curves)
  const polygon = polygonFacts({ vertices: spans.flatMap(s => [s.a, s.b]), curves })
  if (!polygon) return
  const { regular, circum, axes } = polygon
  let prim: string, p: Params
  if (regular && circum) {
    const kind = regularPolygonKind(regular.n)
    if (!kind) return
    prim = kind
    p = { cx: circum.c.x, cy: circum.c.y, R: circum.r, rot: regular.rot }
  } else if (axes.length === 1) {
    const { A, rot, h, w } = axes[0]
    prim = 'itri'
    p = { ax: A.x, ay: A.y, rot, h, w }
  } else return

  // A near-regular outline may satisfy a relation without being the same ink.
  // Verify the actual primitive (including size constraints) before placing it.
  const def = R.primitives.must(prim)
  // Exact boundary sizes can round just outside the parameter range.
  for (const k of def.params) p[k.key] = Math.max(k.min ?? -Infinity, Math.min(k.max ?? Infinity, p[k.key]))
  const ink = contour(def.geom(p).curves)
  if (!sameContour(ink, contour(curves), INK_EPS)) return
  const existing = doc.shapes.find(s => {
    if (s.guide) return false
    const other = R.primitives.must(s.prim)
    return other.family === 'polygon' && sameContour(ink, contour(other.geom(s.p).curves), INK_EPS)
  })
  return { prim, p, existing }
}
