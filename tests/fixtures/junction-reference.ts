// Frozen 597a43b contacts for the historical interstice oracle. Production point
// semantics may change without silently changing that oracle's candidate input.
import { EPS, len } from '../../src/core/math/vec'
import { PointClusters, intersect } from '../../src/core/geometry/intersect'
import type { Curve, Junction } from '../../src/core/sigil/types'

export function referenceJunctions(active: { id: string; geom: { curves: Curve[] } }[], tol: number): Junction[] {
  const bodies = [{ id: 'ward', curves: [{ t: 'circle' as const, c: { x: 0, y: 0 }, r: 1 }] },
    ...active.map(a => ({ id: a.id, curves: a.geom.curves }))]
  const clusters = new PointClusters<string>(tol === EPS ? EPS * 2 : tol)
  type Box = [number, number, number, number]
  const box = (c: Curve): Box =>
    c.t === 'circle' ? [c.c.x - c.r, c.c.y - c.r, c.c.x + c.r, c.c.y + c.r]
      : c.t === 'seg' ? [Math.min(c.a.x, c.b.x), Math.min(c.a.y, c.b.y), Math.max(c.a.x, c.b.x), Math.max(c.a.y, c.b.y)]
        : [-Infinity, -Infinity, Infinity, Infinity]
  const pad = Math.max(tol, EPS) * 2
  const meets = (p: Box, q: Box) => p[0] <= q[2] + pad && q[0] <= p[2] + pad && p[1] <= q[3] + pad && q[1] <= p[3] + pad
  const boxes = bodies.map(b => b.curves.map(box))
  const hull = boxes.map(bs => bs.reduce<Box>((u, v) => [Math.min(u[0], v[0]), Math.min(u[1], v[1]), Math.max(u[2], v[2]), Math.max(u[3], v[3])], [Infinity, Infinity, -Infinity, -Infinity]))
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    if (!meets(hull[i], hull[j])) continue
    for (let ai = 0; ai < bodies[i].curves.length; ai++) {
      const ca = bodies[i].curves[ai], ba = boxes[i][ai]
      if (!meets(ba, hull[j])) continue
      for (let bi = 0; bi < bodies[j].curves.length; bi++) {
        if (!meets(ba, boxes[j][bi])) continue
        for (const p of intersect(ca, bodies[j].curves[bi], tol)) {
          if (len(p) > 1 + EPS * 2) continue
          clusters.add(p, bodies[i].id); clusters.add(p, bodies[j].id)
        }
      }
    }
  }
  return clusters.values().map(c => ({ p: c.p, ids: [...new Set(c.tags)] })).filter(c => c.ids.length >= 2)
}
