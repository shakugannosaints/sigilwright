import Decimal from 'break_eternity.js'
import type { Game } from '../economy/game'
import type { NodeEnv } from '../economy/types'
import { compact, plus, type BPNode, type Flow, type NodeSolveResult } from '../graph/types'
import { ELEMENTS, FUSIONS } from '../sigil/types'
import { INK_IDS, inkResource, type InkId } from './types'
import { PROCESSING_CACHE_LIMIT, type ProcessingSummary } from './processing'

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
export function dyeCost(id: InkId, amount: number, materialYield = 1): Record<string, number> {
  const used = amount / (Number.isFinite(materialYield) ? Math.max(1, materialYield) : 1)
  return id in FUSIONS ? Object.fromEntries(FUSIONS[id as keyof typeof FUSIONS].map(x => [inkResource(x), used / 2]))
    : { 'ink.raw': used }
}
const unlocked = (g: Game, id: InkId) => g.hasResearch(`r.ink.${id in FUSIONS ? 'mixer' : id}`)
/** Same warm set for background preparation and foreground readiness.
 * Excess devices retain native settlement; they must never deadlock the gate. */
export function processingPreparations(g: Game, bounded = true): { id: string; recipe: InkId }[] {
  if (!g.state.inkWorld || !g.hasResearch('r.ink.processing')) return []
  const rows = new Map<string, { id: string; recipe: InkId }>()
  for (const n of g.state.blueprint.nodes) {
    if (!['ink-dyer', 'ink-mixer'].includes(n.type) || !n.design || !g.designReady(n.design)
      || n.cfg?.auto !== 1 && !((n.cfg?.queued ?? 0) > 0)) continue
    const recipe = inkRecipe(n)
    if (recipe && unlocked(g, recipe)) rows.set(`${n.design}:${recipe}`, { id: n.design, recipe })
  }
  const result = [...rows.values()]
  return bounded ? result.slice(-PROCESSING_CACHE_LIMIT) : result
}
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
  processing?: ProcessingSummary
  processingFactor?: number
  processingYield?: number
}
export interface InkProduction {
  /** Net wallet rates, including material consumption. */
  rates: Record<string, Decimal>
  devices: Map<string, InkDeviceProduction>
  orders: Map<string, Decimal>
}
interface Request { node: BPNode; id: InkId; feed: Decimal; request: Decimal; factor: number; yield: number }
interface Group { id: InkId; feed: Decimal; capacity: Decimal; factor: Decimal; nodes: Request[] }

/** Recipes share material fairly by actual requested output. Every drawing's
 * own material bill is retained; device counts never average material yields. */
function allocate(nodes: Request[], available: Record<string, Decimal>): Map<string, Decimal> {
  const remaining = new Map(nodes.map(x => [x.node.id, x.request])), made = new Map(nodes.map(x => [x.node.id, new Decimal(0)]))
  let active = nodes.filter(x => x.request.gt(0))
  while (active.length) {
    const demand: Record<string, Decimal> = {}
    for (const x of active) for (const [res, unit] of Object.entries(dyeCost(x.id, 1, x.yield)))
      demand[res] = (demand[res] ?? new Decimal(0)).add(remaining.get(x.node.id)!.mul(unit))
    let factor = new Decimal(1)
    for (const [res, need] of Object.entries(demand)) if (need.gt(0)) factor = factor.min((available[res] ?? new Decimal(0)).div(need).max(0))
    const exhausted = new Set(Object.entries(demand).filter(([res, need]) => need.gt(0)
      && (available[res] ?? new Decimal(0)).lte(need.mul(factor))).map(([res]) => res))
    for (const x of active) {
      const amount = remaining.get(x.node.id)!.mul(factor)
      made.set(x.node.id, made.get(x.node.id)!.add(amount)); remaining.set(x.node.id, remaining.get(x.node.id)!.sub(amount).max(0))
      for (const [res, unit] of Object.entries(dyeCost(x.id, 1, x.yield)))
        available[res] = (available[res] ?? new Decimal(0)).sub(amount.mul(unit)).max(0)
    }
    if (factor.gte(1)) break
    active = active.filter(x => !Object.keys(dyeCost(x.id, 1, x.yield)).some(res => exhausted.has(res)))
  }
  return made
}

/** Pure interval transaction shared by online ticks, offline events and orders.
 * Compression aggregates the recipe's element supply before evaluating drawings.
 * Materials are billed per device, with finite orders capped before allocation. */
export function planInkProduction(g: Game, base: Record<string, Decimal>, seconds: number, inspectIdle = false): InkProduction {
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
    const inactive = !id || !unlocked(g, id) ? 'locked'
      : node.cfg?.auto !== 1 && !((node.cfg?.queued ?? 0) > 0) ? 'idle' : !feed.gt(0) ? 'element' : undefined
    result.devices.set(node.id, status)
    // Authoritative settlement needs no fresh drawing solve for inactive devices.
    // Background blueprint inspection still reports their actual E/Y.
    if (inactive && !inspectIdle) { status.limitedBy = inactive; continue }
    let factor = 1, materialYield = 1
    if (id && node.design && g.hasResearch('r.ink.processing')) {
      const design = g.state.designs[node.design]
      if (design && g.designReady(design.id)) {
        const processing = g.processingShape(design.id, id)!
        status.processing = processing
        factor = processing.factor; materialYield = processing.yield
      } else { factor = 0; status.limitedBy = 'processing' }
    }
    status.processingFactor = factor; status.processingYield = materialYield
    if (inactive || !id) { status.limitedBy = inactive; continue }
    let group = groups.get(id)
    if (!group) { group = { id, feed: new Decimal(0), capacity: new Decimal(0), factor: new Decimal(1), nodes: [] }; groups.set(id, group) }
    group.feed = group.feed.add(feed); group.nodes.push({ node, id, feed, request: new Decimal(0), factor, yield: materialYield })
  }
  if (!groups.size) return result
  result.rates = { ...base }
  for (const group of groups.values()) {
    const baseCapacity = compressedInkFeed(group.feed).mul(INK_FEED_RATE * efficiency).add(INK_IDLE_RATE)
    for (const x of group.nodes) {
      const capacity = baseCapacity.mul(x.feed.div(group.feed)).mul(x.factor).min(x.feed)
      x.request = x.node.cfg?.auto === 1 ? capacity : capacity.min(new Decimal(x.node.cfg?.queued ?? 0).div(seconds))
      group.capacity = group.capacity.add(capacity)
      result.devices.get(x.node.id)!.capacity = capacity
    }
    group.factor = baseCapacity.gt(0) ? group.capacity.div(baseCapacity) : new Decimal(0)
  }
  const available: Record<string, Decimal> = {}
  for (const res of ['ink.raw', ...INK_IDS.map(inkResource)])
    available[res] = (g.state.res[res] ?? new Decimal(0)).div(seconds).add(base[res] ?? 0).max(0)
  const all = [...groups.values()], basics = all.filter(x => !(x.id in FUSIONS)), mixed = all.filter(x => x.id in FUSIONS)
  const baselineAvailable = { ...available }, basicRates = allocate(basics.flatMap(x => x.nodes), available)
  for (const group of basics) for (const x of group.nodes)
    available[inkResource(group.id)] = available[inkResource(group.id)].add(basicRates.get(x.node.id) ?? 0)
  const mixerAvailable = { ...available }, mixedRates = allocate(mixed.flatMap(x => x.nodes), available)
  for (const group of all) {
    const made = group.id in FUSIONS ? mixedRates : basicRates
    const rate = group.nodes.reduce((n,x) => n.add(made.get(x.node.id) ?? 0), new Decimal(0))
    const consumed = !rate.gt(0) ? new Decimal(0) : rate.gte(group.capacity) ? group.feed
      : feedForRate(rate.div(group.factor), efficiency).max(rate).min(group.feed)
    result.rates[group.id] = (result.rates[group.id] ?? new Decimal(0)).sub(consumed).max(0)
    const res = inkResource(group.id)
    result.rates[res] = (result.rates[res] ?? new Decimal(0)).add(rate)
    const stocks = group.id in FUSIONS ? mixerAvailable : baselineAvailable
    for (const x of group.nodes) {
      const actual = made.get(x.node.id) ?? new Decimal(0), costs = dyeCost(group.id, 1, x.yield)
      for (const [material, unit] of Object.entries(costs))
        result.rates[material] = (result.rates[material] ?? new Decimal(0)).sub(actual.mul(unit))
      const limiter = Object.entries(costs).sort(([a, ca], [b, cb]) =>
        (stocks[a] ?? new Decimal(0)).div(ca).cmp((stocks[b] ?? new Decimal(0)).div(cb)))[0][0]
      const status = result.devices.get(x.node.id)!
      status.rate = actual
      if (x.factor === 0) status.limitedBy = 'processing'
      else if (actual.lt(x.request.mul(.999999))) status.limitedBy = limiter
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
