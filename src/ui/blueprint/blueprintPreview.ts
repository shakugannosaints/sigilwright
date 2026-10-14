import Decimal from 'break_eternity.js'
import type { Game } from '../../core/economy/game'
import type { FlowSolution, NodeFlow } from '../../core/graph/solve'
import type { Flow, FlowAmount } from '../../core/graph/types'
import { ELEMENTS } from '../../core/sigil/types'
import { modValue } from '../../core/stats/stats'
import { R } from '../../core/registry'
import type { InkDeviceProduction } from '../../core/ink/production'
import { libraryAnalysis, type LibraryAnalysis } from '../sigil/presentation'

type Amount = number | string
type WireFlow = Record<string, Amount>
interface WireNode { input: Record<string, WireFlow>; out: Record<string, WireFlow>; produce: WireFlow; info: WireFlow; ports: NodeFlow['ports']; active: boolean }
export interface BlueprintPreview {
  nodes: [string, WireNode][]; links: [string, WireFlow][]
  designs: Record<string, LibraryAnalysis>
  slotsUsed: number; slotsMax: number
  multipliers?: Record<string, number>
  devices?: Record<string, Omit<InkDeviceProduction, 'feed' | 'capacity' | 'rate'> & { feed: string; capacity: string; rate: string }>
}
export interface BlueprintDisplay extends Omit<BlueprintPreview, 'nodes' | 'links' | 'devices'> {
  nodes: Map<string, NodeFlow>; links: Map<string, Flow>
  devices?: Record<string, InkDeviceProduction>
}
const amounts = (x: Record<string, FlowAmount>): WireFlow => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'number' ? v : v.toString()]))
const flows = (x: Record<string, Flow>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, amounts(v)]))
const unpackAmounts = (x: WireFlow): Record<string, FlowAmount> => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'number' ? v : new Decimal(v)]))
const unpackFlows = (x: Record<string, WireFlow>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, unpackAmounts(v) as Flow]))

/** Excludes node dragging; includes the full delivery context and nested revisions. */
export function blueprintPreviewKey(g: Game): string {
  return JSON.stringify([g.geometryContextKey(), g.economicContextKey(), g.designsKey(),
    g.modifiers().map(m => [m.stat, m.op, modValue(m).toString()]), g.state.spatialWorld.placements, g.state.spatialWorld.hub, g.state.spatialWorld.core,
    g.state.blueprint.nodes.map(({ x: _x, y: _y, ...n }) => ({ ...n,
      ...(n.cfg?.queued !== undefined ? { cfg: { ...n.cfg, queued: n.cfg.queued > 0 } } : {}) })), g.state.blueprint.links, g.state.ley])
}

/** Worker-only solve. This never runs on the live Game. */
export function computeBlueprintPreview(g: Game): BlueprintPreview {
  const flow = g.flow, designs: BlueprintPreview['designs'] = {}
  for (const n of g.state.blueprint.nodes) if (n.type === 'sigil' && n.design && !designs[n.design]) {
    const a = g.peekGeometryAnalysis(n.design)
    if (a) {
      const summary = libraryAnalysis(a), production = g.peekProductionShape(n.design)
      if (production) { summary.kind = production.kind; summary.m = production.m }
      designs[n.design] = summary
    }
  }
  const preview = packBlueprintPreview(flow, designs, g.slotsUsed(), g.slotsMax())
  preview.multipliers = Object.fromEntries(g.state.blueprint.nodes.flatMap(n => n.type === 'sigil' && n.design && g.peekProductionShape(n.design)?.kind === 'amplifier'
    ? [[n.id, g.nodeEnv(n).analysis!.m]] : []))
  preview.devices = Object.fromEntries([...g.productionFor(1e-9, true).devices].map(([id, d]) => [id, { feed: d.feed.toString(), capacity: d.capacity.toString(), rate: d.rate.toString(),
    limitedBy: d.limitedBy, processingFactor: d.processingFactor, processingYield: d.processingYield }]))
  return preview
}
function packBlueprintPreview(flow: FlowSolution, designs: BlueprintPreview['designs'], slotsUsed: number, slotsMax: number): BlueprintPreview {
  return { nodes: [...flow.nodes].map(([id, n]) => [id, { ...n, input: flows(n.input), out: flows(n.out), produce: amounts(n.produce), info: amounts(n.info) }]),
    links: [...flow.links].map(([id, f]) => [id, Object.fromEntries(ELEMENTS.map(e => [e, typeof f[e] === 'number' ? f[e] : f[e].toString()]))]), designs, slotsUsed, slotsMax }
}
export function unpackBlueprintPreview(p: BlueprintPreview): BlueprintDisplay {
  return { ...p, devices: p.devices && Object.fromEntries(Object.entries(p.devices).map(([id, d]) => [id, { ...d, feed: new Decimal(d.feed), capacity: new Decimal(d.capacity), rate: new Decimal(d.rate) }])),
    nodes: new Map(p.nodes.map(([id, n]) => [id, { ...n, input: unpackFlows(n.input), out: unpackFlows(n.out), produce: unpackAmounts(n.produce), info: unpackAmounts(n.info) }])),
    links: new Map(p.links.map(([id, f]) => [id, unpackAmounts(f) as Flow])) }
}

/** Existing authoritative cache is safe for startup/SSR; a miss stays pending. */
const displayCaches = new WeakMap<Game, { flow: FlowSolution; display: BlueprintDisplay }>()
export function cachedBlueprintDisplay(g: Game): BlueprintDisplay | undefined {
  const flow = g.peekFlow()
  if (!flow) return undefined
  const cached = displayCaches.get(g)
  if (cached?.flow === flow) return cached.display
  const designs: BlueprintPreview['designs'] = {}
  for (const n of g.state.blueprint.nodes) if (n.design && !designs[n.design]) {
    const a = g.peekGeometryAnalysis(n.design)
    if (a) {
      const summary = libraryAnalysis(a), production = g.peekProductionShape(n.design)
      if (production) { summary.kind = production.kind; summary.m = production.m }
      designs[n.design] = summary
    }
  }
  // Slot usage follows the already solved active graph, avoiding productionShape.
  const slotsUsed = g.state.blueprint.nodes.filter(n => flow.nodes.get(n.id)?.active && R.nodes.get(n.type)?.usesSlot).length
  const lens = g.leyOpen() && g.stats.get('ley.lens') >= 1 ? g.peekLey()?.mul : undefined
  const multipliers = Object.fromEntries(g.state.blueprint.nodes.flatMap(n => n.design && designs[n.design]?.kind === 'amplifier'
    ? [[n.id, (g.hasResearch('r.amplifier') ? designs[n.design].m : 1) * (lens?.[n.id] ?? 1)]] : []))
  const display = { nodes: flow.nodes, links: flow.links, designs, multipliers, slotsUsed, slotsMax: g.slotsMax() }
  displayCaches.set(g, { flow, display })
  return display
}
