import { dist, type V2 } from '../math/vec'
import { closestOnCurve } from '../geometry/intersect'
import { FUSIONS, type Core, type ElementId } from '../sigil/types'
import { inRegion, relationMass, type GeometryRelation, type RegionGeometry, type RegionEdge } from '../geometry/regions'
import { colorAffinity, pigmentRGB } from './pigment'
import { pathParameter, pathPoint } from './paths'
import { inkTotal, type InkAmounts, type InkContext, type InkId } from './types'

export const REGION_COLOR = { density: 8, affinity: 1.25, phase: .5, harmony: 3 } as const
interface Sample { p: V2; length: number; amounts: InkAmounts; coating: number }
const memo = new WeakMap<RegionGeometry, Map<number, Sample[]>>()
const painted = new WeakMap<RegionGeometry, boolean>()
const phaseMemo = new WeakMap<RegionGeometry, WeakMap<GeometryRelation, [number?, number?]>>()
export function edgePaint(g: RegionGeometry, id: number): Sample[] {
  let map = memo.get(g); if (!map) { map = new Map(); memo.set(g, map) }
  const hit = map.get(id); if (hit) return hit
  const e = g.edges[id], cuts = [e.from, e.to], step = Math.max(1, Math.ceil(e.length / .035))
  for (let i = 1; i < step; i++) cuts.push(e.from + (e.to - e.from) * i / step)
  for (const path of e.sources) for (const band of path.shape.ink ?? []) for (const t of [band.from, band.to]) {
    const local = (t * path.total - path.offset) / path.length
    if (local < 0 || local > 1) continue
    const value = pathParameter({ ...path, curve: e.curve }, pathPoint(path, local))
    if (value > e.from && value < e.to) cuts.push(value)
  }
  const ts = [...new Set(cuts)].sort((a, b) => a - b), out: Sample[] = []
  for (let i = 1; i < ts.length; i++) {
    const p = pathPoint({ ...e.sources[0], curve: e.curve }, (ts[i - 1] + ts[i]) / 2), amounts = coating(e, p)
    out.push({ p, length: (ts[i] - ts[i - 1]) / (e.to - e.from) * e.length, amounts, coating: -Math.expm1(-inkTotal(amounts) / REGION_COLOR.density) })
  }
  map.set(id, out); return out
}
/** Density sums paid overlapping layers once at their physical location. */
function coating(e: RegionEdge, p: V2): InkAmounts {
  const out: InkAmounts = {}
  for (const path of e.sources) {
    const t = (path.offset + pathParameter(path, p) * path.length) / path.total
    const band = path.shape.ink?.find(b => t >= b.from && t < b.to)
    if (!band) continue
    for (const [id, n] of Object.entries(band.amounts)) out[id as InkId] = (out[id as InkId] ?? 0) + n! / ((band.to - band.from) * path.total)
  }
  return out
}
const samples = (g: RegionGeometry, ids: number[]) => [...new Set(ids)].flatMap(i => edgePaint(g, i))
const affinity = (ss: Sample[], e: ElementId) => {
  const length = ss.reduce((n, s) => n + s.length, 0)
  return length > 0 ? ss.reduce((n, s) => n + s.length * s.coating * colorAffinity(s.amounts, e), 0) / length : 0
}
const similarity = (a: InkAmounts, b: InkAmounts) => {
  const x = pigmentRGB(a), y = pigmentRGB(b)
  return Math.exp(-14 * x.reduce((n, v, i) => n + ((v - y[i]) / 255) ** 2, 0))
}
function phaseScore(g: RegionGeometry, r: GeometryRelation, opposite: boolean): number {
  let map = phaseMemo.get(g); if (!map) { map = new WeakMap(); phaseMemo.set(g, map) }
  const pair = map.get(r) ?? [], mode = Number(opposite) as 0 | 1
  if (pair[mode] !== undefined) return pair[mode]!
  const score = phaseScoreUncached(g, r, opposite); pair[mode] = score; map.set(r, pair); return score
}
function phaseScoreUncached(g: RegionGeometry, r: GeometryRelation, opposite: boolean): number {
  if (r.orbit?.length && r.mapping) {
    if (r.orbitSteps && r.orbitPeriod) {
      const steps=r.orbitSteps, period=r.orbitPeriod, orbit=r.orbit
      return orbit.reduce((n,side,i)=>n+phaseScore(g,{...r,orbit:undefined,orbitSteps:undefined,
        sides:[side,orbit[(i+1)%orbit.length]],mapping:{...r.mapping!,angle:r.mapping!.angle*((steps[(i+1)%steps.length]-steps[i]+period)%period)}},opposite),0)/orbit.length
    }
    const orbit = r.orbit, n = orbit.length, gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
    let best = 0
    for (let step = 1; step <= Math.floor(n / 2); step++) {
      const order = n / gcd(n, step), weight = (1 - 1 / order) / (1 - 1 / n)
      const score = orbit.reduce((sum, side, i) => sum + phaseScore(g, { ...r, orbit: undefined,
        sides: [side, orbit[(i + step) % n]], mapping: { ...r.mapping!, angle: r.mapping!.angle * step } }, opposite), 0) / n
      best = Math.max(best, score * weight)
    }
    return best
  }
  if (r.closed) {
    const pairs = g.relations.filter(x => x.kind === 'tangent' && !x.closed && x.outlines.every(id => r.outlines.includes(id)))
    return pairs.length ? pairs.reduce((n, x) => n + phaseScore(g, x, opposite), 0) / pairs.length : 0
  }
  let a = samples(g, r.sides[0]), b = samples(g, r.sides[1])
  if (r.contact) {
    const radius = Math.max(.03, Math.min(.15, Math.sqrt(r.area) * .3))
    a = a.filter(s => dist(s.p, r.contact!) < radius); b = b.filter(s => dist(s.p, r.contact!) < radius)
  }
  if (!a.length || !b.length || !a.some(s => s.coating > 0) || !b.some(s => s.coating > 0)) return 0
  const direction = (xs: Sample[], ys: Sample[], reverse: boolean) => {
    let score = 0, length = 0
    for (const s of xs) {
      let target: V2 = s.p
      if (r.kind === 'shared' && r.edges.length) {
        const points = r.edges.map(i => closestOnCurve(s.p, g.edges[i].curve))
        const p = points.reduce((near, p) => dist(p, s.p) < dist(near, s.p) ? p : near, points[0])
        target = { x: 2 * p.x - s.p.x, y: 2 * p.y - s.p.y }
      }
      if (r.mapping) {
        const m = r.mapping, mirror = m.mirror ?? false
        const center = reverse ? m.target ?? m.center : m.center, dest = reverse ? m.center : m.target ?? m.center
        const angle = reverse && !mirror ? -m.angle : m.angle, scale = reverse ? 1 / (m.scale ?? 1) : m.scale ?? 1
        const x = s.p.x - center.x, y = s.p.y - center.y, a = mirror ? angle * 2 : angle
        target = { x: dest.x + scale * (x * Math.cos(a) + y * Math.sin(a) * (mirror ? 1 : -1)),
          y: dest.y + scale * (x * Math.sin(a) + y * Math.cos(a) * (mirror ? -1 : 1)) }
      }
      const other = ys.reduce((near, p) => dist(p.p, target) < dist(near.p, target) ? p : near, ys[0])
      const likeness = similarity(s.amounts, other.amounts), match = opposite ? 1 - likeness : likeness
      score += s.length * Math.min(s.coating, other.coating) * match; length += s.length
    }
    return length > 0 ? score / length : 0
  }
  return (direction(a, b, false) + direction(b, a, true)) / 2
}
export function relevantRelations(g: RegionGeometry, core?: Core) {
  return core ? g.relations.filter(r => core.geometryId && r.outlines.includes(core.geometryId)
    || r.regions.some(id => inRegion(core.center, g.regions[id]))) : g.relations
}
export interface RegionColorBonus { affinity: number; phase: number; harmony: number; multiplier: number; shapeIds: string[] }
/** Raw local color evidence, shared by all uses. Economic callers decide how
 * to allocate the corresponding region's contribution, never its RGB meaning. */
export function relationColor(g: RegionGeometry, element: ElementId, ctx: InkContext, r: GeometryRelation) {
  const opposite = r.kind === 'opposition'
  const phase = (opposite ? ctx.opposite : ctx.similar) ? phaseScore(g, r, opposite) : 0
  const ingredients = FUSIONS[element as keyof typeof FUSIONS]
  let harmony = 0
  if (ingredients && r.kind === 'shared') {
    const a = samples(g, r.sides[0]), b = samples(g, r.sides[1])
    const balance = Math.max(Math.min(affinity(a, ingredients[0]), affinity(b, ingredients[1])),
      Math.min(affinity(a, ingredients[1]), affinity(b, ingredients[0])))
    harmony = balance * affinity(samples(g, r.edges), element)
  }
  return { phase, harmony }
}
/** One geometric correspondence selects one phase mode. Affinity and phase
 * retain the spatial profile; they never compare whole-drawing average colors. */
export function regionColorBonus(g: RegionGeometry, element: ElementId, ctx: InkContext,
  edges: number[] = g.edges.map((_, i) => i), relations = g.relations): RegionColorBonus {
  let hasPaint = painted.get(g)
  if (hasPaint === undefined) { hasPaint = g.edges.some(e => e.sources.some(p => p.shape.ink?.length)); painted.set(g, hasPaint) }
  if (!hasPaint) return { affinity: 0, phase: 0, harmony: 0, multiplier: 1, shapeIds: [] }
  const contract = affinity(samples(g, edges), element), mass = relations.reduce((n, r) => n + relationMass(r), 0)
  let phase = 0, harmony = 0
  for (const r of relations) {
    const weight = relationMass(r), local = relationColor(g, element, ctx, r)
    phase += weight * local.phase; harmony += weight * local.harmony
  }
  phase /= 1 + mass; harmony /= 1 + mass
  return { affinity: contract, phase, harmony,
    multiplier: 1 + ctx.power * (REGION_COLOR.affinity * contract + REGION_COLOR.phase * phase + REGION_COLOR.harmony * harmony),
    shapeIds: [...new Set(edges.flatMap(i => g.edges[i].shapeIds))] }
}
