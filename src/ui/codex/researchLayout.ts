import type { ResearchDef } from '../../core/economy/types'

type Node = Pick<ResearchDef, 'id' | 'col' | 'row' | 'requires'>
/** Append later studies to each original branch without reusing its grid cells. */
export function unifiedResearchNodes<T extends Node & Pick<ResearchDef, 'campaign'>>(nodes: readonly T[]): T[] {
  const offsets = new Map<ResearchDef['campaign'], number>()
  let next = 0
  for (const campaign of [undefined, 'dimension', 'coating'] as const) {
    const group = nodes.filter(r => r.campaign === campaign)
    offsets.set(campaign, next)
    if (group.length) next += Math.max(...group.map(r => r.col)) + 1
  }
  return nodes.map(r => ({ ...r, col: r.col + offsets.get(r.campaign)! }))
}
type Point = { x: number; y: number }
type Side = 'left' | 'right' | 'top' | 'bottom'
type GridNode = Node & { ci: number; ri: number }
type Port = { node: GridNode; side: Side; t: number }
type Span = { lo: number; hi: number }
type Channels = Map<number, Span[][]>
interface Edge {
  key: string
  a: Port
  b: Port
  sourceGap: number
  targetGap: number
  rowGap?: number
  rowLane?: number
  sourceLane?: number
  targetLane?: number
  direct: boolean
}
export interface ResearchLayout {
  width: number
  height: number
  positions: Map<string, Point>
  links: { key: string; prerequisite: string; dependent: string; d: string; points: Point[] }[]
}

const span = (a: number, b: number): Span => ({ lo: Math.min(a, b) - .01, hi: Math.max(a, b) + .01 })
const freeLane = (lanes: Span[][], s: Span): number => {
  const i = lanes.findIndex(lane => lane.every(p => p.hi < s.lo || s.hi < p.lo))
  return i < 0 ? lanes.length : i
}
function reserve(channels: Channels, gap: number, s: Span): number {
  const lanes = channels.get(gap) ?? []
  const lane = freeLane(lanes, s)
  lanes[lane] ??= []
  lanes[lane].push(s)
  channels.set(gap, lanes)
  return lane
}

/** Round only gutter corners; the final straight segment points into the dependent card. */
function roundedPath(points: Point[], radius: number): string {
  const n = (v: number) => Number(v.toFixed(3))
  const pair = (p: Point) => `${n(p.x)},${n(p.y)}`
  let d = `M${pair(points[0])}`
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1]
    const before = Math.hypot(a.x - b.x, a.y - b.y), after = Math.hypot(c.x - b.x, c.y - b.y)
    const r = Math.min(radius, before / 2, after / 2)
    const p = { x: b.x + (a.x - b.x) * r / before, y: b.y + (a.y - b.y) * r / before }
    const q = { x: b.x + (c.x - b.x) * r / after, y: b.y + (c.y - b.y) * r / after }
    d += ` L${pair(p)} Q${pair(b)} ${pair(q)}`
  }
  return `${d} L${pair(points[points.length - 1])}`
}

function simplify(points: Point[]): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const b = out[out.length - 1], a = out[out.length - 2]
    if (b && p.x === b.x && p.y === b.y) continue
    if (a && (a.x === b.x && b.x === p.x || a.y === b.y && b.y === p.y)) out.pop()
    out.push(p)
  }
  return out
}

/** Keep the original tree order. Route in empty gutters, widening only busy gutters. */
export function researchLayout(nodes: readonly Node[], card: { w: number; h: number; scale: number }): ResearchLayout {
  const gx = 48 * card.scale, gy = 22 * card.scale
  const clearance = 8 * card.scale, pitch = 6 * card.scale
  const cols = [...new Set(nodes.map(r => r.col))].sort((a, b) => a - b)
  const rows = [...new Set(nodes.map(r => r.row))].sort((a, b) => a - b)
  const grid = new Map(nodes.map(r => [r.id, { ...r, ci: cols.indexOf(r.col), ri: rows.indexOf(r.row) }]))
  const edges: Edge[] = nodes.flatMap(r => r.requires.filter(id => grid.has(id)).map(id => {
    const a = grid.get(id)!, b = grid.get(r.id)!
    const direct = a.ci === b.ci && Math.abs(a.ri - b.ri) === 1
    const backwards = b.ci < a.ci
    const sideA: Side = direct ? (b.ri > a.ri ? 'bottom' : 'top') : backwards ? 'left' : 'right'
    const sideB: Side = direct ? (b.ri > a.ri ? 'top' : 'bottom') : backwards || b.ci === a.ci ? 'right' : 'left'
    return { key: `${id}-${r.id}`, a: { node: a, side: sideA, t: .5 }, b: { node: b, side: sideB, t: .5 },
      sourceGap: a.ci + Number(sideA === 'right'), targetGap: b.ci + Number(sideB === 'right'), direct }
  })).sort((a, b) => Math.abs(b.a.node.ci - b.b.node.ci) - Math.abs(a.a.node.ci - a.b.node.ci) || a.key.localeCompare(b.key))

  // Opposite sides of a gutter share its terminal lanes. Only the two ends of
  // the same edge may align; otherwise a short stub can mimic a false relation.
  const ports = new Map<string, { port: Port; other: GridNode; key: string }[]>()
  for (const e of edges) for (const [port, other] of [[e.a, e.b.node], [e.b, e.a.node]] as const) {
    const side = port.side === 'left' || port.side === 'right'
    const key = side ? `${port.node.ci + Number(port.side === 'right')}:${port.node.ri}` : `${port.node.id}:${port.side}`
    const group = ports.get(key) ?? []
    group.push({ port, other, key: e.key }); ports.set(key, group)
  }
  for (const group of ports.values()) {
    const terminals = new Map<string, { ports: Port[]; other: GridNode; key: string }>()
    for (const p of group) {
      const terminal = terminals.get(p.key) ?? { ports: [], other: p.other, key: p.key }
      terminal.ports.push(p.port); terminals.set(p.key, terminal)
    }
    const ordered = [...terminals.values()].sort((a, b) => a.other.ri - b.other.ri || a.other.ci - b.other.ci || a.key.localeCompare(b.key))
    const margin = 14 * card.scale / (['top', 'bottom'].includes(group[0].port.side) ? card.w : card.h)
    ordered.forEach((p, i) => { for (const port of p.ports) port.t = margin + (1 - 2 * margin) * (i + .5) / ordered.length })
  }

  const horizontal: Channels = new Map(), vertical: Channels = new Map()
  for (const e of edges.filter(e => !e.direct && e.sourceGap !== e.targetGap)) {
    const a = e.a.node.ri, b = e.b.node.ri
    const choices = a === b ? [a + 1, a].filter(g => g > 0)
      : Array.from({ length: Math.abs(a - b) }, (_, i) => Math.min(a, b) + i + 1)
    const s = span(Math.min(e.sourceGap, e.targetGap) - .25, Math.max(e.sourceGap, e.targetGap) + .25)
    const score = (g: number) => freeLane(horizontal.get(g) ?? [], s) * 100 + Math.abs(g - (a + b + 1) / 2)
    e.rowGap = choices.reduce((best, g) => score(g) < score(best) ? g : best)
    e.rowLane = reserve(horizontal, e.rowGap, s)
  }
  const legs: { gap: number; s: Span; edge: Edge; end: 'sourceLane' | 'targetLane' }[] = []
  for (const e of edges.filter(e => !e.direct)) {
    const yA = 2 * e.a.node.ri + e.a.t, yB = 2 * e.b.node.ri + e.b.t
    if (e.rowGap === undefined) legs.push({ gap: e.sourceGap, s: span(yA, yB), edge: e, end: 'sourceLane' })
    else {
      const y = 2 * e.rowGap - .5
      legs.push({ gap: e.sourceGap, s: span(yA, y), edge: e, end: 'sourceLane' },
        { gap: e.targetGap, s: span(yB, y), edge: e, end: 'targetLane' })
    }
  }
  legs.sort((a, b) => a.s.lo - b.s.lo || b.s.hi - a.s.hi || a.edge.key.localeCompare(b.edge.key))
  for (const leg of legs) leg.edge[leg.end] = reserve(vertical, leg.gap, leg.s)

  const gapSize = (base: number, channels: Channels, g: number) => Math.max(base, 2 * clearance + Math.max(0, (channels.get(g)?.length ?? 0) - 1) * pitch)
  const xGaps = Array.from({ length: cols.length + 1 }, (_, g) => gapSize(gx, vertical, g))
  const yGaps = Array.from({ length: rows.length + 1 }, (_, g) => gapSize(gy, horizontal, g))
  const xs = cols.map(() => 0), ys = rows.map(() => 0)
  for (let i = 1; i < xs.length; i++) xs[i] = xs[i - 1] + card.w + xGaps[i]
  for (let i = 1; i < ys.length; i++) ys[i] = ys[i - 1] + card.h + yGaps[i]
  const positions = new Map(nodes.map(r => [r.id, { x: xs[grid.get(r.id)!.ci], y: ys[grid.get(r.id)!.ri] }]))
  const portPoint = (p: Port): Point => {
    const at = positions.get(p.node.id)!
    if (p.side === 'left' || p.side === 'right') return { x: at.x + (p.side === 'right' ? card.w : 0), y: at.y + card.h * p.t }
    return { x: at.x + card.w * p.t, y: at.y + (p.side === 'bottom' ? card.h : 0) }
  }
  const laneAt = (coords: number[], extent: number, gaps: number[], channels: Channels, g: number, lane: number) =>
    coords[g - 1] + extent + (gaps[g] - ((channels.get(g)?.length ?? 1) - 1) * pitch) / 2 + lane * pitch
  const links = edges.map(e => {
    const a = portPoint(e.a), b = portPoint(e.b)
    let points = [a, b]
    if (!e.direct) {
      const x1 = laneAt(xs, card.w, xGaps, vertical, e.sourceGap, e.sourceLane!)
      points = [a, { x: x1, y: a.y }, { x: x1, y: b.y }, b]
      if (e.rowGap !== undefined) {
        const y = laneAt(ys, card.h, yGaps, horizontal, e.rowGap, e.rowLane!)
        const x2 = laneAt(xs, card.w, xGaps, vertical, e.targetGap, e.targetLane!)
        points = [a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]
      }
    }
    points = simplify(points)
    return { key: e.key, prerequisite: e.a.node.id, dependent: e.b.node.id, points, d: roundedPath(points, 4 * card.scale) }
  })
  const routePoints = links.flatMap(l => l.points)
  return { positions, links,
    width: cols.length ? Math.max(xs[xs.length - 1] + card.w + gx / 2, ...routePoints.map(p => p.x + clearance)) : 0,
    height: rows.length ? Math.max(ys[ys.length - 1] + card.h, ...routePoints.map(p => p.y + clearance)) : 0,
  }
}
