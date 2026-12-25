import { definePrimitive } from '../../core/registry'
import { EPS, TAU, add, angleNear, angleOf, dist, len, near, nearV, polar, sub, type V2 } from '../../core/math/vec'
import type { Params, ShapeGeom, Xf } from '../../core/sigil/types'
import type { Handle, PrimitiveDef } from '../../core/sigil/defs'

export const regularVertices = (c: V2, R: number, rot: number, n: number): V2[] =>
  Array.from({ length: n }, (_, i) => add(c, polar(R, rot + (TAU * i) / n)))

export const center = (p: Params): V2 => ({ x: p.cx, y: p.cy })

export function transformCentered(p: Params, xf: Xf, radiusKey: string, hasRot: boolean): Params {
  const c = xf.point(center(p))
  const out: Params = { ...p, cx: c.x, cy: c.y, [radiusKey]: p[radiusKey] * xf.scale }
  if (hasRot) out.rot = xf.angle(p.rot)
  return out
}

export function centeredHandles(p: Params, radiusKey: string, hasRot: boolean): Handle[] {
  const c = center(p)
  const a = hasRot ? p.rot : Math.PI / 4
  return [
    { id: 'center', p: c, kind: 'move' },
    { id: 'size', p: add(c, polar(p[radiusKey], a)), kind: hasRot ? 'point' : 'size' },
  ]
}

export function centeredDrag(p: Params, handle: string, to: V2, from: { p: Params; at: V2 }, radiusKey: string, hasRot: boolean): Params {
  if (handle === 'center') {
    const d = sub(to, from.at)
    return { ...p, cx: from.p.cx + d.x, cy: from.p.cy + d.y }
  }
  const c = center(p)
  const out: Params = { ...p, [radiusKey]: Math.max(0.01, dist(c, to)) }
  if (hasRot) out.rot = angleOf(sub(to, c))
  return out
}

export const circle = definePrimitive({
  id: 'circle',
  family: 'circle',
  nameKey: 'prim.circle',
  icon: 'circle',
  hotkey: 'C',
  gesture: 'center',
  unlock: null,
  verb: 'circle',
  params: [{ key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'r', kind: 'len', min: 0.01, max: 2 }],
  create: (a, b, o) => ({ cx: a.x, cy: a.y, r: b ? Math.max(0.01, dist(a, b)) : o.defaultSize }),
  geom(p): ShapeGeom {
    const c = center(p)
    return {
      family: 'circle', curves: [{ t: 'circle', c, r: p.r }], vertices: [], anchorPoints: [c], center: c, radius: p.r,
      size: p.r, extent: len(c) + p.r, snaps: [{ p: c, kind: 'center' }],
    }
  },
  load: () => 1.0,
  weight: () => 1.0,
  transform: (p, xf) => transformCentered(p, xf, 'r', false),
  same: (a, b, tol) => nearV(center(a), center(b), tol) && near(a.r, b.r, tol),
  handles: p => centeredHandles(p, 'r', false),
  drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'r', false),
  tone: 0,
})

function polygon(id: string, n: number, load: number, tone: number, verb: string, unlock: string | null, hotkey?: string): PrimitiveDef {
  return definePrimitive({
    id,
    family: 'polygon',
    nameKey: `prim.${id}`,
    icon: id,
    hotkey,
    gesture: 'center',
    unlock,
    verb,
    params: [{ key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'R', kind: 'len', min: 0.01, max: 2 }, { key: 'rot', kind: 'angle' }],
    create: (a, b, o) => b && dist(a, b) > 0.005
      ? { cx: a.x, cy: a.y, R: dist(a, b), rot: angleOf(sub(b, a)) }
      : { cx: a.x, cy: a.y, R: o.defaultSize, rot: o.rot ?? Math.PI / 2 },
    geom(p): ShapeGeom {
      const c = center(p)
      const vs = regularVertices(c, p.R, p.rot, n)
      const curves = vs.map((a, i) => ({ t: 'seg' as const, a, b: vs[(i + 1) % n] }))
      const mids = vs.map((a, i) => ({ p: { x: (a.x + vs[(i + 1) % n].x) / 2, y: (a.y + vs[(i + 1) % n].y) / 2 }, kind: 'mid' as const }))
      return {
        family: 'polygon', curves, vertices: vs, anchorPoints: vs, center: c, radius: p.R, sides: n, size: p.R,
        extent: Math.max(...vs.map(len)),
        snaps: [{ p: c, kind: 'center' }, ...vs.map(q => ({ p: q, kind: 'vertex' as const })), ...mids],
      }
    },
    load: () => load,
    weight: () => 0.3,
    transform: (p, xf) => transformCentered(p, xf, 'R', true),
    same: (a, b, tol) => nearV(center(a), center(b), tol) && near(a.R, b.R, tol) && angleNear(a.rot, b.rot, TAU / n, tol * 2),
    handles: p => centeredHandles(p, 'R', true),
    drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'R', true),
    tone,
  })
}

export const triangle = polygon('tri', 3, 1.2, 7, 'tri', null, 'T')
export const square = polygon('square', 4, 1.5, 5, 'square', 'r.square', 'Q')
export const hexagon = polygon('hex', 6, 1.8, 4, 'hex', 'r.hex', 'H')
export const pentagon = polygon('pent', 5, 1.6, 6, 'pent', 'r.pent', 'G')

/** True star polygons {n/k} (one closed stroke). */
export const STAR_PAIRS: [number, number][] = [[5, 2], [7, 2], [7, 3], [8, 3]]
/**
 * Compound stars offered by the star tool as a drawing shortcut: {n/k} with gcd g > 1 is g rotated copies of a
 * regular polygon, so it is placed as those polygons and counts exactly like drawing them by hand.
 */
export const STAR_COMPOUNDS = [
  { n: 6, k: 2, part: 'tri', sides: 3 },
  { n: 8, k: 2, part: 'square', sides: 4 },
  { n: 10, k: 2, part: 'pent', sides: 5 },
  { n: 12, k: 2, part: 'hex', sides: 6 },
]
const validStar = (n: number, k: number) => STAR_PAIRS.some(([a, b]) => a === n && b === k)

export const star = definePrimitive({
  id: 'star',
  family: 'star',
  nameKey: 'prim.star',
  icon: 'star',
  hotkey: 'P',
  gesture: 'center',
  unlock: 'r.star',
  verb: 'star',
  params: [
    { key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'R', kind: 'len', min: 0.01, max: 2 }, { key: 'rot', kind: 'angle' },
    { key: 'n', kind: 'int', options: [5, 7, 8] }, { key: 'k', kind: 'int', options: [2, 3] },
  ],
  create: (a, b, o) => {
    const n = o.variant?.n ?? 5
    const k = o.variant?.k ?? 2
    return b && dist(a, b) > 0.005
      ? { cx: a.x, cy: a.y, R: dist(a, b), rot: angleOf(sub(b, a)), n, k }
      : { cx: a.x, cy: a.y, R: o.defaultSize, rot: o.rot ?? Math.PI / 2, n, k }
  },
  expand(p) {
    const c = STAR_COMPOUNDS.find(x => x.n === Math.round(p.n) && x.k === Math.round(p.k))
    if (!c) return null
    const g = c.n / c.sides
    return Array.from({ length: g }, (_, i) => ({ prim: c.part, p: { cx: p.cx, cy: p.cy, R: p.R, rot: p.rot + (i * 2 * Math.PI) / c.n } }))
  },
  normalize(p) {
    let n = Math.round(p.n)
    let k = Math.round(p.k)
    if (!validStar(n, k)) {
      const byN = STAR_PAIRS.find(([a]) => a === n)
      if (byN) k = byN[1]
      else { n = 5; k = 2 }
    }
    return { ...p, n, k }
  },
  geom(p): ShapeGeom {
    const c = center(p)
    const n = p.n
    const k = p.k
    const vs = regularVertices(c, p.R, p.rot, n)
    const curves = vs.map((a, i) => ({ t: 'seg' as const, a, b: vs[(i + k) % n] }))
    // The central face is bounded by all chords, whose normals are offset by
    // kπ/n. Adjacent boundary lines meet at a further π/n, modulo 2π/n.
    const rin = (p.R * Math.cos((Math.PI * k) / n)) / Math.cos(Math.PI / n)
    const inner = regularVertices(c, rin, p.rot + ((k + 1) % 2) * Math.PI / n, n)
    return {
      family: 'star', curves, vertices: vs, anchorPoints: vs, center: c, radius: p.R, sides: n, star: { n, k, inner },
      size: p.R, extent: Math.max(...vs.map(len)),
      snaps: [{ p: c, kind: 'center' }, ...vs.map(q => ({ p: q, kind: 'vertex' as const })),
        ...curves.map(edge => ({ p: { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 }, kind: 'mid' as const })),
        ...inner.map(q => ({ p: q, kind: 'intersection' as const }))],
    }
  },
  load: p => 0.3 * p.n,
  weight: p => 0.25 * p.n,
  transform: (p, xf) => transformCentered(p, xf, 'R', true),
  same: (a, b, tol) => a.n === b.n && a.k === b.k && nearV(center(a), center(b), tol) && near(a.R, b.R, tol) && angleNear(a.rot, b.rot, TAU / a.n, tol * 2),
  handles: p => centeredHandles(p, 'R', true),
  drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'R', true),
  tone: 11,
})

export { EPS }
