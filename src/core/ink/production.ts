import Decimal from 'break_eternity.js'
import type { Game } from '../economy/game'
import type { NodeEnv } from '../economy/types'
import { compact, plus, type BPNode, type Flow, type NodeSolveResult } from '../graph/types'
import { ELEMENTS, FUSIONS } from '../sigil/types'
import { INK_IDS, inkResource, type InkId } from './types'
import { analyzeProcessing, type ProcessingAnalysis } from './processing'

/** Trial balance: 100 minutes per unfed raw ink. Feeding has no hard rate cap. */
export const INK_IDLE_RATE = .01 / 60
export const INK_FEED_RATE = .01 / 60
export const INK_FEED_REFERENCE = '1e18'

/** Logarithmic pressure with a gentle quadratic lift, calibrated against the
 * recovered graduation economy. This dimensionless feed term has no hard cap. */
export function compressedInkFeed(feed: Decimal): Decimal {
  const x = feed.max(0).div(INK_FEED_REFERENCE).add(1).log10()
  return x.add(x.pow(2).mul(.005))
}
function feedForRate(rate: Decimal, efficiency: number): Decimal {
  const boost = rate.sub(INK_IDLE_RATE).max(0).div(INK_FEED_RATE * efficiency)
  // Stable positive root of boost = x + .005*x², avoiding cancellation near 0.
  const x = boost.mul(2).div(boost.mul(.02).add(1).sqrt().add(1))
  // At least one element unit per ink; the tiny base speed still needs material.
  return Decimal.pow(10, x).sub(1).mul(INK_FEED_REFERENCE).max(rate)
}
const realChannel = (flow: Flow | undefined, id: typeof ELEMENTS[number], env: Pick<NodeEnv, 'unit' | 'aetherUnit'>) =>
  new Decimal(flow?.[id] ?? 0).mul(id === 'aether' ? env.aetherUnit ?? 1 : env.unit)

export function solveInkSource(input: Record<string, Flow>, env: NodeEnv): NodeSolveResult {
  const channels = ELEMENTS.map(id => realChannel(input.in, id, env)), total = channels.reduce((a, b) => a.add(b), new Decimal(0))
  const concentration = total.gt(0) ? channels.reduce((n, x) => n + x.div(total).toNumber() ** 2, 0) : 1
  const diversity = Math.max(0, 1 / concentration - 1)
  const efficiency = env.stats.get('ink.raw.feed') * (1 + env.stats.get('ink.raw.diversity') * diversity)
  const raw = compressedInkFeed(total).mul(INK_FEED_RATE * efficiency).add(env.stats.get('ink.raw.rate'))
  return { out: {}, produce: { 'ink.raw': compact(raw) }, info: { feed: compact(total), capacity: compact(raw), diversity } }
}

/** Ink devices are element sinks. Return their inputs to storage first; the
 * shared production plan deducts only the element flow actually used. There
 * are no downstream ports whose delivery could depend on inventory timing. */
export function solveInkDevice(input: Record<string, Flow>): NodeSolveResult {
  const produce: NodeSolveResult['produce'] = {}
  for (const flow of Object.values(input)) for (const id of ELEMENTS) produce[id] = plus(produce[id] ?? 0, flow[id] ?? 0)
  return { out: {}, produce, info: {} }
}
export function inkRecipe(node: BPNode): InkId | undefined {
  const id = INK_IDS[node.cfg?.color ?? (node.type === 'ink-mixer' ? 4 : 0)]
  return id && (id in FUSIONS) === (node.type === 'ink-mixer') ? id : undefined
}
export function dyeCost(id: InkId, amount: number): Record<string, number> {
  return id in FUSIONS ? Object.fromEntries(FUSIONS[id as keyof typeof FUSIONS].map(x => [inkResource(x), amount / 2]))
    : { 'ink.raw': amount }
}
const unlocked = (g: Game, id: InkId) => g.hasResearch(`r.ink.${id in FUSIONS ? 'mixer' : id}`)
export function queueInk(g: Game, nodeId: string, amount: number): boolean {
  const node = g.state.blueprint.nodes.find(n => n.id === nodeId)
  if (!g.state.inkWorld || !node || !['ink-dyer', 'ink-mixer'].includes(node.type)
    || !(amount > 0) || !Number.isFinite(amount) || amount > 1e9) return false
  const id = inkRecipe(node), queued = (node.cfg?.queued ?? 0) + amount
  if (!id || !unlocked(g, id) || !Number.isFinite(queued) || queued > 1e9) return false
  g.setNodeCfg(nodeId, { queued, auto: 0 })
  return true
}

export interface InkDeviceProduction {
  feed: Decimal
  capacity: Decimal
  rate: Decimal
  /** Resource id, or a non-material state. */
  limitedBy?: 'idle' | 'locked' | 'element' | string
  processing?: ProcessingAnalysis
  processingFactor?: number
}
export interface InkProduction {
  /** Net wallet rates, including material consumption. */
  rates: Record<string, Decimal>
  devices: Map<string, InkDeviceProduction>
  orders: Map<string, Decimal>
}
interface Group { id: InkId; feed: Decimal; capacity: Decimal; request: Decimal; factor: number;
  nodes: { node: BPNode; feed: Decimal; request: Decimal; factor: number }[] }

/** Proportional allocation, continuing with unaffected recipes after a material
 * runs out. Splitting/reordering devices cannot change a recipe's total budget. */
function allocate(groups: Group[], available: Record<string, Decimal>): Map<InkId, Decimal> {
  const remaining = new Map(groups.map(x => [x.id, x.request])), made = new Map(groups.map(x => [x.id, new Decimal(0)]))
  let active = groups.filter(x => x.request.gt(0))
  while (active.length) {
    const demand: Record<string, Decimal> = {}
    for (const x of active) for (const [res, unit] of Object.entries(dyeCost(x.id, 1)))
      demand[res] = (demand[res] ?? new Decimal(0)).add(remaining.get(x.id)!.mul(unit))
    let factor = new Decimal(1)
    for (const [res, need] of Object.entries(demand)) if (need.gt(0)) factor = factor.min((available[res] ?? new Decimal(0)).div(need).max(0))
    const exhausted = new Set(Object.entries(demand).filter(([res, need]) => need.gt(0)
      && (available[res] ?? new Decimal(0)).lte(need.mul(factor))).map(([res]) => res))
    for (const x of active) {
      const amount = remaining.get(x.id)!.mul(factor)
      made.set(x.id, made.get(x.id)!.add(amount)); remaining.set(x.id, remaining.get(x.id)!.sub(amount).max(0))
      for (const [res, unit] of Object.entries(dyeCost(x.id, 1))) available[res] = (available[res] ?? new Decimal(0)).sub(amount.mul(unit)).max(0)
    }
    if (factor.gte(1)) break
    active = active.filter(x => !Object.keys(dyeCost(x.id, 1)).some(res => exhausted.has(res)))
  }
  return made
}

/** Pure per-interval transaction. Stocks and that interval's source output are
 * shared fairly before settlement, so online, offline and finite orders use
 * the same rule. Never call g.produce here (that getter owns this plan). */
export function planInkProduction(g: Game, base: Record<string, Decimal>, seconds: number): InkProduction {
  const result: InkProduction = { rates: base, devices: new Map(), orders: new Map() }
  if (!g.state.inkWorld || !(seconds > 0)) return result
  const groups = new Map<InkId, Group>(), units = g.flowUnit(), efficiency = g.stats.get('ink.processing.mul')
  for (const node of g.state.blueprint.nodes) {
    if (node.type === 'ink-source') {
      const info = g.flow.nodes.get(node.id)?.info
      result.devices.set(node.id, { feed: new Decimal(info?.feed ?? 0), capacity: new Decimal(info?.capacity ?? 0), rate: new Decimal(info?.capacity ?? 0) })
      continue
    }
    if (!['ink-dyer', 'ink-mixer'].includes(node.type)) continue
    const id = inkRecipe(node), feed = id ? realChannel(g.flow.nodes.get(node.id)?.input.in, id, units).max(0) : new Decimal(0)
    const status: InkDeviceProduction = { feed, capacity: new Decimal(0), rate: new Decimal(0) }
    let factor = 1
    if (id && node.design && g.hasResearch('r.ink.processing')) {
      const design = g.state.designs[node.design]
      if (design && g.designReady(design.id)) {
        status.processing = analyzeProcessing(design.doc, id, g.ctx())
        factor = status.processing.factor
      } else { factor = 0; status.limitedBy = 'processing' }
    }
    status.processingFactor = factor
    result.devices.set(node.id, status)
    if (!id || !unlocked(g, id)) { status.limitedBy = 'locked'; continue }
    if (node.cfg?.auto !== 1 && !(node.cfg?.queued! > 0)) { status.limitedBy = 'idle'; continue }
    if (!feed.gt(0)) { status.limitedBy = 'element'; continue }
    let group = groups.get(id)
    if (!group) { group = { id, feed: new Decimal(0), capacity: new Decimal(0), request: new Decimal(0), factor: 1, nodes: [] }; groups.set(id, group) }
    group.feed = group.feed.add(feed); group.nodes.push({ node, feed, request: new Decimal(0), factor })
  }
  if (!groups.size) return result
  result.rates = { ...base }
  for (const group of groups.values()) {
    const baseCapacity = compressedInkFeed(group.feed).mul(INK_FEED_RATE * efficiency).add(INK_IDLE_RATE)
    group.factor = group.feed.gt(0) ? group.nodes.reduce((n, x) => n + x.feed.div(group.feed).toNumber() * x.factor, 0) : 1
    group.capacity = baseCapacity.mul(group.factor).min(group.feed)
    const scale = group.factor > 0 ? group.capacity.div(baseCapacity.mul(group.factor)) : new Decimal(0)
    for (const x of group.nodes) {
      const capacity = baseCapacity.mul(x.feed.div(group.feed)).mul(x.factor).mul(scale)
      x.request = capacity
      group.request = group.request.add(x.request)
      result.devices.get(x.node.id)!.capacity = capacity
    }
  }
  const available: Record<string, Decimal> = {}
  for (const res of ['ink.raw', ...INK_IDS.map(inkResource)])
    available[res] = (g.state.res[res] ?? new Decimal(0)).div(seconds).add(base[res] ?? 0).max(0)
  const all = [...groups.values()], basics = all.filter(x => !(x.id in FUSIONS)), mixed = all.filter(x => x.id in FUSIONS)
  const nodeRates = new Map<string, Decimal>()
  const capOrder = (group: Group, rate: Decimal) => group.nodes.reduce((total, x) => {
    const share = group.request.gt(0) ? rate.mul(x.request.div(group.request)) : new Decimal(0)
    const actual = x.node.cfg?.auto === 1 ? share : share.min(new Decimal(x.node.cfg?.queued ?? 0).div(seconds))
    nodeRates.set(x.node.id, actual)
    return total.add(actual)
  }, new Decimal(0))
  const baselineAvailable = { ...available }, made = allocate(basics, available)
  for (const group of basics) {
    const rate = capOrder(group, made.get(group.id)!)
    made.set(group.id, rate); available[inkResource(group.id)] = available[inkResource(group.id)].add(rate)
  }
  const mixerAvailable = { ...available }
  for (const [id, rate] of allocate(mixed, available)) made.set(id, capOrder(groups.get(id)!, rate))
  for (const group of all) {
    const rate = made.get(group.id) ?? new Decimal(0)
    const consumed = !rate.gt(0) ? new Decimal(0) : rate.gte(group.capacity) ? group.feed
      : feedForRate(rate.div(group.factor), efficiency).max(rate).min(group.feed)
    result.rates[group.id] = (result.rates[group.id] ?? new Decimal(0)).sub(consumed).max(0)
    const res = inkResource(group.id)
    result.rates[res] = (result.rates[res] ?? new Decimal(0)).add(rate)
    for (const [material, unit] of Object.entries(dyeCost(group.id, 1))) result.rates[material] = (result.rates[material] ?? new Decimal(0)).sub(rate.mul(unit))
    const stocks = group.id in FUSIONS ? mixerAvailable : baselineAvailable
    const limiter = Object.entries(dyeCost(group.id, 1)).sort(([a, ca], [b, cb]) =>
      (stocks[a] ?? new Decimal(0)).div(ca).cmp((stocks[b] ?? new Decimal(0)).div(cb)))[0][0]
    for (const x of group.nodes) {
      const actual = nodeRates.get(x.node.id) ?? new Decimal(0)
      const status = result.devices.get(x.node.id)!
      status.rate = actual
      if (x.factor === 0) status.limitedBy = 'processing'
      const wanted = x.node.cfg?.auto === 1 ? x.request : x.request.min(new Decimal(x.node.cfg?.queued ?? 0).div(seconds))
      if (actual.lt(wanted.mul(.999999))) status.limitedBy = limiter
      if (x.node.cfg?.auto !== 1) result.orders.set(x.node.id, actual.mul(seconds))
    }
  }
  return result
}
export function finishInkOrders(g: Game, production: InkProduction): void {
  for (const [id, amount] of production.orders) {
    const node = g.state.blueprint.nodes.find(n => n.id === id)
    if (!node?.cfg || !amount.gt(0)) continue
    const left = new Decimal(node.cfg.queued ?? 0).sub(amount)
    node.cfg.queued = left.lte(1e-12) ? 0 : left.toNumber()
  }
}

/** Split only at actual ink events, rather than forcing tiny offline ticks.
 * Depletion and order completion can change allocation during a long interval. */
export function inkProductionWake(g: Game): number {
  if (!g.state.inkWorld) return Infinity
  const production = g.productionFor()
  let next = Infinity
  for (const [res, rate] of Object.entries(production.rates)) if (res.startsWith('ink.') && rate.lt(0) && g.state.res[res]?.gt(0))
    next = Math.min(next, g.state.res[res].div(rate.neg()).toNumber())
  for (const id of production.orders.keys()) {
    const node = g.state.blueprint.nodes.find(n => n.id === id), rate = production.devices.get(id)!.rate
    if (rate.gt(0)) next = Math.min(next, new Decimal(node?.cfg?.queued ?? 0).div(rate).toNumber())
  }
  return next > 1e-9 ? next : Infinity
}
