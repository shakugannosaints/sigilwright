import { boundaryIndex } from '../geometry/entities'
import { distToCurve } from '../geometry/intersect'
import { dist, len, modAngle, TAU, type V2 } from '../math/vec'
import type { Features } from './types'

export const AMP_STRUCTURE_LEVELS = 5

/** All measures use ward coordinates, never rendered pixels or editing-object counts. */
export const AMP_STRUCTURE = {
  clearance: .04,
  lensArea: .2,
  minLayerRatio: 1.35,
  maxLayerRatio: 3,
  wheel: { weight: .8, throughput: 0 },
  petals: { weight: 3.2, throughput: 0 },
  tangent: { weight: 0, throughput: 7.5 },
  align: { weight: 2, throughput: 1.2 },
  outlets: { weight: 0, throughput: .25 },
} as const
export type AmplifierStructureLaw = 'wheel' | 'petals' | 'tangent' | 'align' | 'outlets'

export interface AmplifierCircle { id: string; ids: string[]; c: V2; r: number }
export interface AmplifierWheel {
  c: V2; d: number; r: number; n: number; phase: number
  circles: AmplifierCircle[]; ids: string[]; ports: string[]; frames: string[]
  area: number; score: number; lens: number; tangent: boolean; contacts: number
}
export interface AmplifierStructureProof {
  score: number; ids: string[]; points: V2[]; count: number
}
export interface AmplifierStructureFacts {
  wheels: AmplifierWheel[]
  proofs: Partial<Record<AmplifierStructureLaw, AmplifierStructureProof>>
}
const memo = new WeakMap<Features, AmplifierStructureFacts>()
const unique = <T>(xs: T[]) => [...new Set(xs)]
const ZERO: V2 = { x: 0, y: 0 }

/** Deterministic complete-link buckets; tolerances prove facts, not rounded hash keys. */
function groups<T>(xs: T[], value: (x: T) => number, tol: number): T[][] {
  const out: T[][] = []
  for (const x of [...xs].sort((a, b) => value(a) - value(b))) {
    const last = out[out.length - 1]
    if (last && value(x) - value(last[0]) <= tol) last.push(x)
    else out.push([x])
  }
  return out
}

/** Circle-only physical grammar. Assembled circular boundaries use the same proof. */
export function amplifierStructure(f: Features): AmplifierStructureFacts {
  const cached = memo.get(f)
  if (cached) return cached
  const result: AmplifierStructureFacts = { wheels: [], proofs: {} }
  const tol = f.tol
  const circles = boundaryIndex(f).outlines.flatMap(e => e.geom.family === 'circle' && e.geom.center && e.geom.radius
    ? [{ id: e.id, ids: e.sourceIds, c: e.geom.center, r: e.geom.radius }] : [])
  if (circles.length < 3) { memo.set(f, result); return result }
  const radiusGroups = groups(circles, c => c.r, tol).filter(g => g.length >= 3)
  // A local wheel must have a drawn containing frame. The ward supplies the root frame.
  const centers = [ZERO]
  const smallest = Math.min(...circles.map(c => c.r))
  for (const circle of circles) if (circle.r > 2 * smallest &&
    !centers.some(c => dist(c, circle.c) <= tol)) centers.push(circle.c)
  const physicalCost = (s: Features['active'][number]) => Math.max(s.weight, s.load,
    ...(f.aliases?.get(s.id) ?? []).map(id => {
      const a = f.byId.get(id)
      return a ? Math.max(a.weight, a.load) : 0
    }))
  const costs = new Map(f.active.map(s => [s.id, physicalCost(s)]))
  const total = [...costs.values()].reduce((a, b) => a + b, 0)
  const participation = (ids: string[]) => {
    const members = new Set(ids)
    const own = f.active.reduce((n, s) => n + (members.has(s.id) ? costs.get(s.id)! : 0), 0)
    return total ? Math.min(1, own / total) ** 2 : 0
  }
  for (const center of centers) {
    const isRoot = len(center) <= tol
    const frames = circles.filter(c => dist(c.c, center) <= tol)
    const extent = isRoot ? 1 : Math.max(0, ...frames.map(c => c.r))
    for (const radii of radiusGroups) {
      const candidates = radii.map(circle => ({ circle, d: dist(circle.c, center) }))
        .filter(x => x.d > x.circle.r + tol && x.d + x.circle.r <= extent + tol)
      for (const ring of groups(candidates, x => x.d, tol)) {
        if (ring.length < 3) continue
        const n = ring.length, r = ring[0].circle.r, d = ring[0].d
        const members = ring.map(x => ({ ...x.circle, angle: modAngle(Math.atan2(x.circle.c.y - center.y, x.circle.c.x - center.x)) }))
          .sort((a, b) => a.angle - b.angle)
        if (members.some((x, i) => Math.abs((i + 1 < n ? members[i + 1].angle : members[0].angle + TAU) - x.angle - TAU / n) * d > tol)) continue
        const pitch = 2 * d * Math.sin(Math.PI / n)
        // Only neighbours may overlap; a central hole and separated petals stay legible.
        const nonAdjacent = n > 3 ? 2 * d * Math.sin(2 * Math.PI / n) : 2 * d
        if (nonAdjacent - 2 * r < AMP_STRUCTURE.clearance * r - tol) continue
        const inner = frames.filter(c => c.r <= d - r + tol).sort((a, b) => b.r - a.r)[0]
        const outer = frames.filter(c => c.r >= d + r - tol).sort((a, b) => a.r - b.r)[0]
        const frameIds = unique([...(inner?.ids ?? []), ...(outer?.ids ?? [])])
        const own = new Set([...members.flatMap(c => c.ids), ...frameIds])
        const ports: string[] = []
        let portCount = 0
        for (const circle of members) {
          const radial = { x: (circle.c.x - center.x) / d, y: (circle.c.y - center.y) / d }
          const tip = { x: circle.c.x + r * radial.x, y: circle.c.y + r * radial.y }
          const port = f.active.find(s => s.family === 'ray' && s.geom.curves.some(curve => curve.t === 'ray'
            && dist(curve.o, tip) <= tol && dist(curve.d, radial) <= tol))
          if (port) { ports.push(port.id); own.add(port.id); portCount++ }
        }
        const clear = f.active.every(s => own.has(s.id) || s.geom.curves.every(curve =>
          members.every(circle => distToCurve(circle.c, curve) >= r * (1 + AMP_STRUCTURE.clearance) - tol)))
        if (!clear) continue
        // No triple overlap: exact disk union is n disks minus n neighbouring lenses.
        const x = Math.min(1, pitch / (2 * r))
        const lens = pitch < 2 * r - tol ? 2 * r * r * (Math.acos(x) - x * Math.sqrt(1 - x * x)) : 0
        const area = Math.max(0, Math.min(1, n * (Math.PI * r * r - lens) / Math.PI))
        const ids = unique([...own])
        result.wheels.push({ c: center, d, r, n, phase: members[0].angle, circles: members,
          ids, ports: portCount === n ? ports : [], frames: frameIds, area, score: area * participation(ids),
          lens: Math.min(1, lens / (Math.PI * r * r * AMP_STRUCTURE.lensArea)),
          tangent: Math.abs(pitch - 2 * r) <= tol,
          contacts: Number(!!inner && Math.abs(inner.r - (d - r)) <= tol)
            + Number(!!outer && Math.abs(outer.r - (d + r)) <= tol || isRoot && Math.abs(1 - d - r) <= tol) })
      }
    }
  }
  const keep = (law: AmplifierStructureLaw, proof: AmplifierStructureProof) => {
    if (proof.score > (result.proofs[law]?.score ?? 0)) result.proofs[law] = proof
  }
  for (const w of result.wheels) {
    const proof = { score: w.score, ids: w.ids, points: w.circles.map(c => c.c), count: w.n }
    keep('wheel', proof)
    if (w.lens > 0) keep('petals', { ...proof, score: w.score * w.lens })
    if (w.tangent) keep('tangent', { ...proof, score: w.score * (.6 + .2 * w.contacts) })
    if (w.ports.length) keep('outlets', proof)
  }
  for (let i = 0; i < result.wheels.length; i++) for (let j = i + 1; j < result.wheels.length; j++) {
    const [a, b] = [result.wheels[i], result.wheels[j]].sort((x, y) => x.d - y.d)
    if (a.n !== b.n || dist(a.c, b.c) > tol || b.d / a.d < AMP_STRUCTURE.minLayerRatio
      || b.d / a.d > AMP_STRUCTURE.maxLayerRatio || Math.abs(a.r / a.d - b.r / b.d) * a.d > tol
      || b.d - b.r - a.d - a.r < AMP_STRUCTURE.clearance * Math.min(a.r, b.r) - tol) continue
    const step = Math.PI / a.n, phase = (b.phase - a.phase) / step
    if (Math.abs(phase - Math.round(phase)) * step * b.d > tol) continue
    const ids = unique([...a.ids, ...b.ids])
    keep('align', { score: Math.min(1, a.area + b.area) * participation(ids), ids,
      points: [...a.circles, ...b.circles].map(c => c.c), count: a.n })
  }
  memo.set(f, result)
  return result
}
