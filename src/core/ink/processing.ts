import { R } from '../registry'
import { intersect } from '../geometry/intersect'
import { dist, type V2 } from '../math/vec'
import { FUSIONS, type SigilDoc } from '../sigil/types'
import { colorAffinity } from './pigment'
import { pathNearest, pathParameter, pathPoint, shapePaths, type InkPath } from './paths'
import { inkTotal, type InkAmounts, type InkId } from './types'

/** Fixed apparatus interfaces, in ward coordinates. Processing reads this layer
 * only; it never imports geometric P, generator output or amplifier multipliers. */
export const PROCESSING = {
  width: .04, portRadius: .025, coatingDensity: 8, reaction: 2.5,
  reference: .2, maxPaths: 480, maxEdges: 3200, maxIntersections: 2400, maxSamples: 16000,
} as const
export interface ProcessingPort { p: V2; role: 'in' | 'out'; element?: InkId }
export function processingPorts(recipe: InkId): ProcessingPort[] {
  const ingredients = FUSIONS[recipe as keyof typeof FUSIONS]
  return ingredients ? [
    { p: { x: -.85, y: -.35 }, role: 'in', element: ingredients[0] },
    { p: { x: -.85, y: .35 }, role: 'in', element: ingredients[1] },
    { p: { x: .85, y: 0 }, role: 'out' },
  ] : [{ p: { x: -.85, y: 0 }, role: 'in' }, { p: { x: .85, y: 0 }, role: 'out' }]
}
export interface ProcessingEdge {
  a: V2; b: V2; shapeIds: string[]; flow: number; completion: number; crowding: number
}
export interface ProcessingAnalysis {
  recipe: InkId; factor: number; transport: number; completion: number; processed: number
  balance: number; length: number; crowding: number; edges: ProcessingEdge[]; ports: ProcessingPort[]
  warning?: 'limit' | 'disconnected' | 'convergence'
  ignoredReferences: number
}
interface Path { path: InkPath; sources: InkPath[]; cuts: number[]; overlaps: Path[] }
interface Sample { p: V2; length: number; amounts: InkAmounts; cell: string; share: number; completion?: number }
interface Edge { a: number; b: number; length: number; points: V2[]; ids: string[]; samples: Sample[]; g: number; flow: number; completion: number }
const cache = new WeakMap<SigilDoc, Map<InkId, ProcessingAnalysis>>()
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const pointKey = (p: V2) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`
const cellCoordinate = (v: number) => Math.sign(v) * Math.floor(Math.abs(v / PROCESSING.width) + .5 + 1e-8)
const curveKey = (p: InkPath) => p.curve.t === 'circle'
  ? `c:${pointKey(p.curve.c)}:${Math.round(p.curve.r * 1e6)}`
  : [pointKey(pathPoint(p, 0)), pointKey(pathPoint(p, 1))].sort().join(':')
/** Integrate contact on exact spatial-cell boundaries, rather than choosing a
 * different sampling lattice when a player splits the same stroke in two. */
function contactCuts(path: InkPath, lo: number, hi: number): number[] {
  const cuts = [lo, hi], c = path.curve, w = PROCESSING.width
  const add = (t: number) => { if (t > lo + 1e-12 && t < hi - 1e-12) cuts.push(t) }
  for (const axis of ['x', 'y'] as const) {
    const a = pathPoint(path, 0)[axis], b = pathPoint(path, 1)[axis]
    const min = c.t === 'circle' ? c.c[axis] - c.r : Math.min(a, b)
    const max = c.t === 'circle' ? c.c[axis] + c.r : Math.max(a, b)
    for (let cell = Math.ceil(min / w - .5); cell <= Math.floor(max / w - .5); cell++) {
      const boundary = (cell + .5) * w
      if (c.t === 'seg' && Math.abs(b - a) > 1e-12) add((boundary - a) / (b - a))
      else if (c.t === 'circle') {
        const ratio = Math.max(-1, Math.min(1, (boundary - c.c[axis]) / c.r))
        const angle = axis === 'x' ? Math.acos(ratio) : Math.asin(ratio)
        for (const value of [angle, axis === 'x' ? -angle : Math.PI - angle]) add((value / (2 * Math.PI) + 1) % 1)
      }
    }
  }
  return [...new Set(cuts.map(t => Math.round(t * 1e12) / 1e12))].sort((a, b) => a - b)
}
function coating(sources: InkPath[], p: V2): InkAmounts {
  const out: InkAmounts = {}
  for (const path of sources) {
    const t = (path.offset + pathParameter(path, p) * path.length) / path.total
    const band = path.shape.ink?.find(b => t >= b.from && t < b.to)
    if (!band) continue
    for (const [id, n] of Object.entries(band.amounts))
      out[id as InkId] = (out[id as InkId] ?? 0) + n! / ((band.to - band.from) * path.total)
  }
  return out
}

/** Sparse, diagonally preconditioned conjugate gradient. Disconnected components
 * are removed first. Failure is explicit, never a partially settled capacity. */
function pressure(points: V2[], edges: Edge[], fixed: Map<number, number>): number[] | undefined {
  const adjacent = points.map(() => [] as { n: number; g: number }[])
  for (const e of edges) { adjacent[e.a].push({ n: e.b, g: e.g }); adjacent[e.b].push({ n: e.a, g: e.g }) }
  const visited = new Set<number>(), live = new Set<number>()
  for (let i = 0; i < points.length; i++) {
    if (visited.has(i)) continue
    const component = [i]; visited.add(i)
    for (let at = 0; at < component.length; at++) for (const e of adjacent[component[at]])
      if (!visited.has(e.n)) { visited.add(e.n); component.push(e.n) }
    if (component.some(n => fixed.get(n) === 0) && component.some(n => fixed.get(n) === 1)) component.forEach(n => live.add(n))
  }
  const nodes = [...live].filter(n => !fixed.has(n)), indices = new Map(nodes.map((n, i) => [n, i]))
  const diagonal = nodes.map(n => adjacent[n].reduce((s, e) => s + e.g, 0))
  const b = nodes.map(n => adjacent[n].reduce((s, e) => s + (fixed.get(e.n) ?? 0) * e.g, 0))
  const multiply = (x: number[]) => nodes.map((n, i) => diagonal[i] * x[i] - adjacent[n].reduce((s, e) =>
    s + (indices.has(e.n) ? e.g * x[indices.get(e.n)!] : 0), 0))
  const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)
  const x = nodes.map(() => 0), r = [...b], z = r.map((v, i) => v / diagonal[i]); let direction = [...z], rz = dot(r, z)
  const tolerance = Math.max(1e-22, dot(b, b) * 1e-18)
  for (let iteration = 0; dot(r, r) > tolerance; iteration++) {
    if (iteration > 1600 || !Number.isFinite(rz)) return
    const ad = multiply(direction), denom = dot(direction, ad)
    if (!(denom > 0)) return
    const alpha = rz / denom
    for (let i = 0; i < x.length; i++) { x[i] += alpha * direction[i]; r[i] -= alpha * ad[i]; z[i] = r[i] / diagonal[i] }
    const next = dot(r, z), beta = next / rz; rz = next
    direction = z.map((v, i) => v + beta * direction[i])
  }
  return points.map((_, n) => live.has(n) ? fixed.get(n) ?? clamp(x[indices.get(n)!]) : 0)
}

/** Reaction states are fractions of one conserved virtual processing stream:
 * unconditioned A/B, conditioned A/B, finished product. Geometry supplies flow;
 * real inventory is billed only for finished ink by production.ts. */
type Packet = [number, number, number, number, number]
function react(packet: Packet, e: Edge, flow: number, recipe: InkId): Packet {
  const p: Packet = [...packet], ingredients = FUSIONS[recipe as keyof typeof FUSIONS]
  for (const s of e.samples) {
    const density = inkTotal(s.amounts), area = s.length * s.share
    const k = PROCESSING.reaction * area * -Math.expm1(-density / PROCESSING.coatingDensity)
    if (!(k > 0)) { s.completion = p[4]; continue }
    if (!ingredients) {
      const made = p[0] * -Math.expm1(-k * colorAffinity(s.amounts, recipe) / flow)
      p[0] -= made; p[4] += made
    } else {
      // Two half steps reduce splitting error; merging remains a real node event.
      for (let step = 0; step < 2; step++) {
        for (const i of [0, 1] as const) {
          const made = p[i] * -Math.expm1(-k * .5 * colorAffinity(s.amounts, ingredients[i]) / flow)
          p[i] -= made; p[i + 2] += made
        }
        const paired = Math.min(p[2], p[3]) * -Math.expm1(-k * .5 * colorAffinity(s.amounts, recipe) / flow)
        p[2] -= paired; p[3] -= paired; p[4] += 2 * paired
      }
    }
    s.completion = p[4]
  }
  return p
}

export function analyzeProcessing(doc: SigilDoc, recipe: InkId): ProcessingAnalysis {
  const hit = cache.get(doc)?.get(recipe); if (hit) return hit
  const result = solveProcessing(doc, recipe)
  if (!cache.has(doc)) cache.set(doc, new Map())
  cache.get(doc)!.set(recipe, result)
  return result
}
function solveProcessing(doc: SigilDoc, recipe: InkId): ProcessingAnalysis {
  const ports = processingPorts(recipe), base: ProcessingAnalysis = {
    recipe, factor: 0, transport: 0, completion: 0, processed: 0, balance: 0, length: 0, crowding: 0,
    edges: [], ports, ignoredReferences: doc.shapes.filter(s => s.prim === 'sub' && !s.guide).length,
  }
  const grouped = new Map<string, Path>()
  for (const shape of doc.shapes) {
    const primitive = R.primitives.get(shape.prim)
    if (!primitive || shape.guide || shape.prim === 'sub' || primitive.nested) continue
    const geom = primitive.geom(shape.p)
    if (!Number.isFinite(geom.extent) || geom.extent > 1 + 1e-6) continue
    for (const path of shapePaths(shape)) {
      const key = curveKey(path), old = grouped.get(key)
      if (old) old.sources.push(path)
      else grouped.set(key, { path, sources: [path], cuts: [0, 1], overlaps: [] })
      if (grouped.size > PROCESSING.maxPaths) return { ...base, warning: 'limit' }
    }
  }
  const paths = [...grouped].sort(([a], [b]) => a.localeCompare(b)).map(([, p]) => p)
  paths.forEach(p => p.overlaps.push(p))
  // Coincident lines share one conductor; all paid coatings still affect density.
  for (const p of paths) for (const source of p.sources) for (const band of source.shape.ink ?? []) for (const t of [band.from, band.to]) {
    const local = (t * source.total - source.offset) / source.length
    if (local > 0 && local < 1) p.cuts.push(pathParameter(p.path, pathPoint(source, local)))
  }
  let intersections = 0
  for (let i = 0; i < paths.length; i++) for (let j = i + 1; j < paths.length; j++) {
    const a = paths[i], b = paths[j]
    if (a.path.curve.t === 'seg' && b.path.curve.t === 'seg') {
      const ac = a.path.curve, bc = b.path.curve, dx = ac.b.x - ac.a.x, dy = ac.b.y - ac.a.y
      if (Math.abs(dx * (bc.b.y - bc.a.y) - dy * (bc.b.x - bc.a.x)) < 1e-8
        && Math.abs(dx * (bc.a.y - ac.a.y) - dy * (bc.a.x - ac.a.x)) < 1e-8) {
        a.overlaps.push(b); b.overlaps.push(a)
      }
    }
    const crossings = intersect(a.path.curve, b.path.curve, 1e-6)
    // Collinear overlaps expose their endpoints to the shared edge union.
    for (const t of [0, 1]) {
      const pa = pathPoint(a.path, t), pb = pathPoint(b.path, t)
      if (dist(pa, pathNearest(b.path, pa)) < 1e-6) crossings.push(pa)
      if (dist(pb, pathNearest(a.path, pb)) < 1e-6) crossings.push(pb)
    }
    for (const point of crossings) { a.cuts.push(pathParameter(a.path, point)); b.cuts.push(pathParameter(b.path, point)) }
    if ((intersections += crossings.length) > PROCESSING.maxIntersections) return { ...base, warning: 'limit' }
  }
  const points: V2[] = [], index = new Map<string, number>()
  const node = (p: V2) => {
    const key = pointKey(p); if (index.has(key)) return index.get(key)!
    index.set(key, points.length); points.push(p); return points.length - 1
  }
  const fixed = new Map<number, number>(), inletNodes: number[][] = []
  for (const port of ports) {
    const nodes: number[] = []
    for (const path of paths) {
      const p = pathNearest(path.path, port.p)
      if (dist(p, port.p) > PROCESSING.portRadius) continue
      path.cuts.push(pathParameter(path.path, p)); const n = node(p)
      fixed.set(n, port.role === 'in' ? 1 : 0); if (!nodes.includes(n)) nodes.push(n)
    }
    if (port.role === 'in') inletNodes.push(nodes)
  }
  const edges: Edge[] = [], edgeMap = new Map<string, Edge>()
  let sampleCount = 0
  for (const path of paths) {
    const cuts = [...new Set(path.cuts.map(t => Math.round(clamp(t) * 1e10) / 1e10))].sort((a, b) => a - b)
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1], hi = cuts[i], length = (hi - lo) * path.path.length
      if (length < 1e-7) continue
      const contact = contactCuts(path.path, lo, hi), steps = contact.length - 1, line = contact.map(t => pathPoint(path.path, t))
      const a = node(line[0]), b = node(line.at(-1)!), midpoint = pathPoint(path.path, (lo + hi) / 2)
      const key = `${[a, b].sort((a, b) => a - b).join(':')}:${pointKey(midpoint)}`, existing = edgeMap.get(key)
      if (existing) { existing.ids = [...new Set([...existing.ids, ...path.sources.map(p => p.shape.id)])]; continue }
      if ((sampleCount += steps) > PROCESSING.maxSamples) return { ...base, warning: 'limit' }
      const samples = Array.from({ length: steps }, (_, n) => {
        const p = pathPoint(path.path, (contact[n] + contact[n + 1]) / 2)
        // Overlapping partial lines use all coatings on the same physical stroke.
        const sources = path.overlaps.filter(other => dist(p, pathNearest(other.path, p)) < 1e-7).flatMap(other => other.sources)
        return { p, length: (contact[n + 1] - contact[n]) * path.path.length, amounts: coating(sources, p), cell: `${cellCoordinate(p.x)},${cellCoordinate(p.y)}`, share: 1 }
      })
      const edge: Edge = { a, b, length, points: line, ids: path.sources.map(p => p.shape.id), samples, g: 0, flow: 0, completion: 0 }
      edgeMap.set(key, edge); edges.push(edge)
      if (edges.length > PROCESSING.maxEdges) return { ...base, warning: 'limit' }
    }
  }
  const cells = new Map<string, number>()
  for (const e of edges) for (const s of e.samples) cells.set(s.cell, (cells.get(s.cell) ?? 0) + s.length)
  for (const e of edges) {
    for (const s of e.samples) s.share = Math.min(1, PROCESSING.width / cells.get(s.cell)!)
    const share = e.samples.reduce((n, s) => n + s.length * s.share, 0) / e.length
    e.g = share / e.length
  }
  const potentials = pressure(points, edges, fixed)
  if (!potentials) return { ...base, warning: 'convergence' }
  for (const e of edges) {
    e.flow = (potentials[e.a] - potentials[e.b]) * e.g
    if (e.flow < 0) { [e.a, e.b] = [e.b, e.a]; e.points.reverse(); e.samples.reverse(); e.flow = -e.flow }
    if (e.flow < 1e-9) e.flow = 0
  }
  const outgoing = points.map(() => [] as Edge[]), incoming = points.map(() => 0)
  for (const e of edges) { outgoing[e.a].push(e); incoming[e.b] += e.flow }
  const inletFlows = inletNodes.map(nodes => nodes.reduce((sum, n) => sum + outgoing[n].reduce((s, e) => s + e.flow, 0), 0))
  const total = inletFlows.reduce((a, b) => a + b, 0), normalization = 1 / Math.max(1, total)
  const packets = points.map(() => [0, 0, 0, 0, 0] as Packet)
  for (let i = 0; i < inletNodes.length; i++) for (const n of inletNodes[i]) {
    const flow = outgoing[n].reduce((s, e) => s + e.flow, 0)
    packets[n][i] += flow * normalization
  }
  let processed = 0
  for (const n of points.map((_, i) => i).sort((a, b) => potentials[b] - potentials[a] || a - b)) {
    const isInlet = fixed.get(n) === 1, q = (isInlet ? outgoing[n].reduce((s, e) => s + e.flow, 0) : incoming[n]) * normalization
    if (!(q > 1e-9)) continue
    const packet = packets[n].map(v => v / q) as Packet
    if (fixed.get(n) === 0) { processed += packets[n][4]; continue }
    for (const e of outgoing[n]) {
      const flow = e.flow * normalization; if (!(flow > 1e-9)) continue
      const output = react(packet, e, flow, recipe); e.completion = output[4]
      for (let k = 0; k < 5; k++) packets[e.b][k] += output[k] * flow
    }
  }
  const length = edges.reduce((s, e) => s + e.length, 0), area = edges.reduce((s, e) => s + e.samples.reduce((v, p) => v + p.length * p.share, 0), 0)
  const transport = clamp(total * normalization)
  processed = Math.min(transport, processed)
  return { ...base, length, transport, processed, factor: processed / PROCESSING.reference,
    completion: transport > 0 ? clamp(processed / transport) : 0, crowding: length > 0 ? clamp(1 - area / length) : 0,
    balance: inletFlows.length === 2 && total > 0 ? 2 * Math.min(...inletFlows) / total : transport > 0 ? 1 : 0,
    warning: inletFlows.some(f => f <= 1e-9) ? 'disconnected' : undefined,
    edges: edges.flatMap(e => e.points.slice(1).map((b, i) => ({ a: e.points[i], b, shapeIds: e.ids,
      flow: e.flow * normalization, completion: e.samples[i]?.completion ?? e.completion, crowding: clamp(1 - e.g * e.length) }))) }
}
