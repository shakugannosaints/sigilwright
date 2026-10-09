import { intersect } from '../geometry/intersect'
import { dist, type V2 } from '../math/vec'
import type { SigilDoc } from '../sigil/types'
import { shapePaths, pathNearest, pathParameter, pathPoint, type InkPath } from './paths'
import { paintInterval } from './pigment'
import { inkTotal, type InkAmounts } from './types'

interface Edge { a: number; b: number; length: number; path: InkPath; from: number; to: number }
/** Equal-distance spreading along real current-layer connections. A simultaneous
 * wave splits at junctions without relying on shape creation / array order. */
export function flowInk(doc: SigilDoc, origin: V2, amounts: InkAmounts, coverage = .1, allowed?: string[]): { doc: SigilDoc; length: number; used: number; limited?: boolean } {
  const requested = inkTotal(amounts)
  if (!(requested > 0) || !Number.isFinite(requested) || !(coverage > 0)) return { doc, length: 0, used: 0 }
  const paths = doc.shapes.filter(s => !allowed || allowed.includes(s.id)).flatMap(shapePaths)
  if (!paths.length) return { doc, length: 0, used: 0 }
  if (paths.length > 1200) return { doc, length: 0, used: 0, limited: true }
  const cuts = paths.map(() => [0, 1])
  let seed = 0, nearest = Infinity, at = 0
  for (let i = 0; i < paths.length; i++) {
    const p = pathNearest(paths[i], origin), d = dist(p, origin)
    if (d < nearest) { nearest = d; seed = i; at = pathParameter(paths[i], p) }
  }
  cuts[seed].push(at)
  const bounds = paths.map(p => p.curve.t === 'circle'
    ? [p.curve.c.x - p.curve.r, p.curve.c.y - p.curve.r, p.curve.c.x + p.curve.r, p.curve.c.y + p.curve.r]
    : [Math.min(pathPoint(p, 0).x, pathPoint(p, 1).x), Math.min(pathPoint(p, 0).y, pathPoint(p, 1).y), Math.max(pathPoint(p, 0).x, pathPoint(p, 1).x), Math.max(pathPoint(p, 0).y, pathPoint(p, 1).y)])
  let crossings = 0
  for (let i = 0; i < paths.length; i++) for (let j = i + 1; j < paths.length; j++) {
    const a = bounds[i], b = bounds[j]
    if (a[0] > b[2] + 1e-6 || b[0] > a[2] + 1e-6 || a[1] > b[3] + 1e-6 || b[1] > a[3] + 1e-6) continue
    for (const p of intersect(paths[i].curve, paths[j].curve, 1e-6)) {
      cuts[i].push(pathParameter(paths[i], p)); cuts[j].push(pathParameter(paths[j], p))
      if (++crossings > 6000) return { doc, length: 0, used: 0, limited: true }
    }
  }
  const points: V2[] = [], edges: Edge[] = [], adjacency: { next: number; length: number }[][] = []
  const buckets = new Map<string, number[]>()
  const node = (p: V2): number => {
    const x = Math.round(p.x / 1e-6), y = Math.round(p.y / 1e-6)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const n of buckets.get(`${x + dx}:${y + dy}`) ?? []) if (dist(points[n], p) <= 1e-6) return n
    const n = points.length; points.push(p); adjacency.push([])
    const key = `${x}:${y}`; buckets.set(key, [...buckets.get(key) ?? [], n]); return n
  }
  let start = 0
  for (let i = 0; i < paths.length; i++) {
    const values = [...new Set(cuts[i].map(t => Math.round(t * 1e12) / 1e12))].sort((a, b) => a - b)
    const nodes = values.map(t => node(pathPoint(paths[i], t)))
    if (i === seed) start = node(pathPoint(paths[i], at))
    for (let j = 1; j < values.length; j++) {
      const length = (values[j] - values[j - 1]) * paths[i].length
      if (!(length > 1e-10)) continue
      const a = nodes[j - 1], b = nodes[j]
      edges.push({ a, b, length, path: paths[i], from: values[j - 1], to: values[j] })
      adjacency[a].push({ next: b, length }); adjacency[b].push({ next: a, length })
    }
  }
  const distances = points.map(() => Infinity); distances[start] = 0
  const heap: { node: number; distance: number }[] = []
  const push = (node: number, distance: number) => {
    const item = { node, distance }; let i = heap.length; heap.push(item)
    while (i > 0) { const parent = (i - 1) >> 1; if (heap[parent].distance <= distance) break; heap[i] = heap[parent]; i = parent }
    heap[i] = item
  }
  push(start, 0)
  while (heap.length) {
    const item = heap[0], last = heap.pop()!
    if (heap.length) {
      let i = 0
      while (2 * i + 1 < heap.length) {
        let child = 2 * i + 1
        if (child + 1 < heap.length && heap[child + 1].distance < heap[child].distance) child++
        if (heap[child].distance >= last.distance) break
        heap[i] = heap[child]; i = child
      }
      heap[i] = last
    }
    if (item.distance !== distances[item.node]) continue
    for (const edge of adjacency[item.node]) {
      const distance = item.distance + edge.length
      if (distance < distances[edge.next]) { distances[edge.next] = distance; push(edge.next, distance) }
    }
  }
  const intervals = (edge: Edge, radius: number): [number, number][] => {
    if (!Number.isFinite(distances[edge.a])) return []
    const left = Math.max(0, Math.min(edge.length, radius - distances[edge.a])), right = Math.max(0, Math.min(edge.length, radius - distances[edge.b]))
    return left + right >= edge.length ? [[0, edge.length]] : [...(left > 0 ? [[0, left] as [number, number]] : []), ...(right > 0 ? [[edge.length - right, edge.length] as [number, number]] : [])]
  }
  const component = edges.filter(e => Number.isFinite(distances[e.a])), reachable = component.reduce((n, e) => n + e.length, 0)
  const length = Math.min(reachable, requested * coverage), used = length / coverage
  let lo = 0, hi = reachable + 1
  for (let i = 0; i < 48; i++) { const mid = (lo + hi) / 2, sum = component.reduce((n, e) => n + intervals(e, mid).reduce((v, [a, b]) => v + b - a, 0), 0); if (sum < length) lo = mid; else hi = mid }
  const shapes = new Map(doc.shapes.map(s => [s.id, s]))
  // The lower bound cannot exceed the requested dose through binary-search rounding.
  for (const edge of component) for (const [a, b] of intervals(edge, lo)) {
    const from = (edge.path.offset + edge.path.length * edge.from + a) / edge.path.total
    const to = (edge.path.offset + edge.path.length * edge.from + b) / edge.path.total
    const dose = Object.fromEntries(Object.entries(amounts).map(([id, n]) => [id, n! / requested * (b - a) / coverage])) as InkAmounts
    shapes.set(edge.path.shape.id, paintInterval(shapes.get(edge.path.shape.id)!, from, to, dose))
  }
  return { doc: { ...doc, shapes: doc.shapes.map(s => shapes.get(s.id)!) }, length, used }
}
