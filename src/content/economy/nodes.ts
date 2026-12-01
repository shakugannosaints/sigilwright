import { defineNodeType, R } from '../../core/registry'
import { ELEMENTS, type ElementId, type SigilAnalysis } from '../../core/sigil/types'
import { addFlow, amplifyFlow, elementFlow, compact, plus, times, scaleFlow, zeroFlow, type FlowAmount, type Flow, type NodeSolveResult, type PortDef } from '../../core/graph/types'
import Decimal, { type DecimalSource } from 'break_eternity.js'
import type { NodeEnv } from '../../core/economy/types'
import { BAL } from './balance'
import type { BPNode } from '../../core/graph/types'
import type { AmplifierInkBonus } from '../../core/ink/types'
import type { PaintResult } from '../../core/paint/types'

export const routingLimit = (env: NodeEnv): number => env.stats.get('routing.ports') >= 6 ? 6 : 3
export const routingCount = (node: BPNode, env: NodeEnv): number => Math.max(2, Math.min(routingLimit(env), Math.floor(Number.isFinite(node.cfg?.n) ? node.cfg!.n : 2)))

const sumInputs = (input: Record<string, Flow>): Flow => {
  return Object.values(input).reduce(addFlow, zeroFlow())
}

/** Flow total in flow units (element channels are in units already; aether is raw). */
export const unitTotal = (f: Flow, env: NodeEnv): FlowAmount => plus(ELEMENTS.reduce<FlowAmount>((sum, e) => e === 'aether' ? sum : plus(sum, f[e]), 0),
  env.aetherUnit ? compact(env.aetherUnit.mul(f.aether).div(env.unit)) : times(f.aether, env.inv))

/** Generator rate: per-element P × logarithmic four-element resonance × economy multipliers. */
export function generatorRates(env: Omit<NodeEnv, 'analysis'> & { analysis?: Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour'> & {
  economy?: { output: Record<ElementId, DecimalSource>; geometricFour: DecimalSource }
} }): Flow {
  const a = env.analysis
  const out = zeroFlow()
  if (!a || a.kind !== 'generator') return out
  // Resonance reads the geometric total: the ring inscription stays a flat, capped multiplier.
  const boost = new Decimal(a.economy?.geometricFour ?? a.geometricFour).div(10).add(1).log2().mul(Math.max(0, env.k - 1)).add(1)
  const g = env.stats.getD('output.mul')
  const ley = env.ley ?? 1
  for (const e of ELEMENTS) {
    const value = new Decimal(a.economy?.output[e] ?? a.output[e])
    if (e === 'aether' || !value.gt(0)) continue
    // output.mul × element mul, expressed in flow units (exact for any magnitude).
    out[e] = compact(g.mul(env.stats.getD(`${e}.mul`)).div(env.unit).mul(value).mul(boost).mul(ley))
  }
  // Aether keeps its own economy (raw units): pentagon geometry × aether multipliers only.
  out.aether = compact(env.stats.getD('aether.mul').mul(a.economy?.output.aether ?? a.output.aether).mul(ley).div(env.aetherUnit ?? 1))
  return out
}

/** Real per-second budget, shared by the solver and the design preview. */
export function amplifierCapacity(env: { stats: NodeEnv['stats']; analysis?: Pick<SigilAnalysis, 'kind' | 'T'> & { economy?: { paint?: PaintResult } } }): Decimal {
  const a = env.analysis
  return a?.kind === 'amplifier' ? env.stats.getD('ampT.mul').mul(env.stats.getD('output.mul')).mul(a.T)
    .mul(a.economy?.paint?.amplifier?.capacity ?? 1) : new Decimal(0)
}

export function amplifierTerms(env: NodeEnv): { m: number; T: FlowAmount } {
  const a = env.analysis
  if (!a || a.kind !== 'amplifier') return { m: 1, T: 0 }
  // T in flow units.
  return { m: a.m, T: compact(amplifierCapacity(env).div(env.unit)) }
}

/** The geometric/ley multiplier is shared; pigment specializes its extra gain. */
export function amplifierElementMultiplier(a: { m: number; economy?: { amplifierInk?: AmplifierInkBonus } }, element: ElementId): number {
  return 1 + (a.m - 1) * (a.economy?.amplifierInk?.gain[element] ?? 1)
}

defineNodeType({
  id: 'sigil',
  nameKey: 'node.sigil',
  descKey: 'node.sigil.desc',
  icon: 'sigil',
  usesSlot: true,
  unlock: null,
  ports(node, env): PortDef[] {
    if (env.unresolved) return [{ id: 'in', dir: 'in' }, { id: 'out', dir: 'out' }, ...ELEMENTS.map(element => ({ id: element, dir: 'out' as const, element }))]
    const a = env.analysis
    if (!a) return []
    // Keep existing amplification connections dormant when the saved purpose
    // changes; switching back can resume them without rebuilding the blueprint.
    if (a.kind === 'amplifier' || a.kind === 'processing') return [{ id: 'in', dir: 'in' }, ...(node.cfg?.separate === 1
      ? ELEMENTS.map(e => ({ id: e, dir: 'out' as const, element: e }))
      : [{ id: 'out', dir: 'out' as const }])]
    if (node.cfg?.combined === 1) return [{ id: 'out', dir: 'out' }]
    return ELEMENTS.filter(e => new Decimal(a.economy?.output[e] ?? a.output[e]).gt(0)).map(e => ({ id: e, dir: 'out' as const, element: e as ElementId }))
  },
  solve(node, input, env): NodeSolveResult {
    const a = env.analysis
    if (!a) return { out: {}, produce: {}, info: {} }
    if (a.kind === 'processing') return { out: {}, produce: {}, info: {} }
    if (a.kind === 'generator') {
      const r = generatorRates(env)
      if (node.cfg?.combined === 1) return { out: { out: r }, produce: {}, info: { total: unitTotal(r, env) } }
      const out: Record<string, Flow> = {}
      for (const e of ELEMENTS) if (new Decimal(a.economy?.output[e] ?? a.output[e]).gt(0)) out[e] = { ...zeroFlow(), [e]: r[e] }
      return { out, produce: {}, info: { total: unitTotal(r, env) } }
    }
    const inF = sumInputs(input)
    const tot = unitTotal(inF, env)
    const { m, T } = amplifierTerms(env)
    const capacity = amplifierCapacity(env)
    const coating = a.economy?.paint?.amplifier
    const baseCapacity = capacity.div(coating?.capacity ?? 1)
    // Convert the bounded extra-output share into an INPUT throughput budget.
    // Very high geometric m therefore cannot turn one coating into unbounded gain.
    const paintFollow = (coating?.follow ?? 0) / Math.max(1, ...ELEMENTS.map(e => amplifierElementMultiplier(a, e) - 1))
    // One shared Decimal budget also works when the independent aether scale is
    // hundreds of orders below the four-element scale.
    const follow = env.stats.get('amp.follow')
    const chainLimit = Math.max(1, Math.floor(env.stats.get('amp.chain')))
    const chainEfficiency = env.stats.get('amp.efficiency')
    const chainFullDepth = Math.max(1, Math.floor(env.stats.get('amp.fullDepth')))
    const result = amplifyFlow(inF, chainLimit, eligible => {
      const ordinary = ELEMENTS.reduce<FlowAmount>((sum, e) => e === 'aether' ? sum : plus(sum, eligible[e]), 0)
      const raw = env.unit.mul(ordinary).add(env.aetherUnit ? env.aetherUnit.mul(eligible.aether) : eligible.aether)
      const fraction = raw.gt(0) ? baseCapacity.div(raw).min(1) : new Decimal(0)
      // Preserve the established fast path and rounding for unpainted circuits.
      if (!a.economy?.amplifierInk && follow <= 0) {
        const coloredFraction = raw.gt(0) ? capacity.div(raw).add(paintFollow).min(1) : new Decimal(0)
        return scaleFlow(eligible, raw.gt(0) ? compact(coloredFraction.mul(m - 1).add(1)) : 1)
      }
      const channels = ELEMENTS.filter(e => eligible[e] !== 0).map(e => {
        const unit = e === 'aether' ? env.aetherUnit ?? new Decimal(1) : env.unit
        const input = unit.mul(eligible[e])
        const base = follow > 0 ? input.min(baseCapacity.add(input.mul(follow))) : input.mul(fraction)
        return { e, unit, input, base, remaining: input.sub(base).max(0) }
      })
      const remaining = channels.reduce((n, c) => n.add(c.remaining), new Decimal(0))
      // Keep the earned legacy following effect. All NEW coating throughput is
      // a single budget, allocated proportionally across the remaining channels.
      const extraBudget = capacity.sub(baseCapacity).add(raw.mul(paintFollow))
      const extraFraction = remaining.gt(0) ? extraBudget.div(remaining).clamp(0, 1) : new Decimal(0)
      const output = zeroFlow()
      for (const { e, unit, input, base, remaining } of channels) {
        const extra = amplifierElementMultiplier(a, e) - 1
        const amplified = base.add(remaining.mul(extraFraction))
        output[e] = compact(input.add(amplified.mul(extra)).div(unit))
      }
      return output
    }, { efficiency: chainEfficiency, fullDepth: chainFullDepth })
    const amplified = result.flow
    const outTot = unitTotal(amplified, env)
    const out = node.cfg?.separate === 1
      ? Object.fromEntries(ELEMENTS.map(e => [e, elementFlow(amplified, e)]))
      : { out: amplified }
    const ordinary = ELEMENTS.reduce<FlowAmount>((sum, e) => e === 'aether' ? sum : plus(sum, result.eligible[e]), 0)
    const raw = env.unit.mul(ordinary).add(env.aetherUnit ? env.aetherUnit.mul(result.eligible.aether) : result.eligible.aether)
    const util = capacity.gt(0) ? raw.div(capacity).clamp(0, 1).toNumber() : 0
    return { out, produce: {}, info: { util, m, T, paintFollow: coating?.follow ?? 0, in: tot, total: outTot,
      ...(a.economy?.amplifierInk ? {
        ...Object.fromEntries(ELEMENTS.map(e => [`m.${e}`, amplifierElementMultiplier(a, e)])),
        ...Object.fromEntries(ELEMENTS.map(e => [`in.${e}`, result.eligible[e]])),
      } : {}),
      chainLimit, chainDepth: result.depth, chainEfficiency, chainFullDepth,
      effectiveM: new Decimal(tot).gt(0) ? compact(new Decimal(outTot).div(tot)) : 1,
      chainBlocked: unitTotal(result.blocked, env) } }
  },
})

defineNodeType({
  id: 'condenser',
  nameKey: 'node.condenser',
  descKey: 'node.condenser.desc',
  icon: 'condenser',
  usesSlot: false,
  unlock: null,
  ports: () => [{ id: 'in', dir: 'in' }],
  solve(_node, input, env) {
    const f = sumInputs(input)
    // Mana in flow units; the game applies the unit and condense.mul (see Game.produceUnit).
    let mana: FlowAmount = 0
    for (const e of ELEMENTS) mana = plus(mana, times(f[e], (R.resources.get(e)?.condense ?? 1) * (e === 'aether' && !env.aetherUnit ? env.inv : 1)))
    // Aether passes through the condenser into storage.
    const produce: Record<string, FlowAmount> = { mana }
    if (new Decimal(f.aether).gt(0)) produce.aether = f.aether
    return { out: {}, produce, info: { in: unitTotal(f, env), mana } }
  },
})

defineNodeType({
  id: 'altar',
  nameKey: 'node.altar',
  descKey: 'node.altar.desc',
  icon: 'altar',
  usesSlot: false,
  unlock: 'altar',
  ports: () => [{ id: 'in', dir: 'in' }],
  solve(_node, input, env) {
    const f = sumInputs(input)
    const kinds = ELEMENTS.filter(e => new Decimal(f[e]).mul(e === 'aether' ? env.aetherUnit ?? 1 : env.unit).gt('1e-9')).length
    // Insight in flow units; the game applies the unit and insight.mul.
    const tot = unitTotal(f, env)
    const factor = BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1))
    const insight = times(env.aetherUnit ? ELEMENTS.reduce<FlowAmount>((sum, e) => e === 'aether' ? sum : plus(sum, f[e]), 0) : tot, factor)
    return { out: {}, produce: { insight, ...(env.aetherUnit ? { 'insight.aether': times(f.aether, factor) } : {}) }, info: { in: tot, insight, kinds } }
  },
})

defineNodeType({
  id: 'splitter',
  nameKey: 'node.splitter',
  descKey: 'node.splitter.desc',
  icon: 'splitter',
  usesSlot: false,
  unlock: 'r.splitter',
  ports: (node, env) => {
    const n = routingCount(node, env)
    return [{ id: 'in', dir: 'in' }, ...Array.from({ length: n }, (_, i) => ({ id: `o${i + 1}`, dir: 'out' as const }))]
  },
  solve(node, input, env) {
    const n = routingCount(node, env)
    const w = Array.from({ length: n }, (_, i) => Math.max(0, node.cfg?.[`w${i + 1}`] ?? 1))
    const sw = w.reduce((a, b) => a + b, 0) || 1
    const f = sumInputs(input)
    const out: Record<string, Flow> = {}
    w.forEach((x, i) => { out[`o${i + 1}`] = scaleFlow(f, x / sw) })
    return { out, produce: {}, info: { in: unitTotal(f, env) } }
  },
})

defineNodeType({
  id: 'merger', nameKey: 'node.merger', descKey: 'node.merger.desc', icon: 'splitter',
  usesSlot: false, unlock: 'r.merger',
  ports: (node, env) => [
    { id: 'in', dir: 'in' },
    ...(node.cfg?.separate === 1
      ? (env.routingElements ?? ELEMENTS).map(e => ({ id: e, dir: 'out' as const, element: e }))
      : [{ id: 'out', dir: 'out' as const }]),
  ],
  solve(node, input, env) {
    const f = sumInputs(input)
    const out = node.cfg?.separate === 1
      ? Object.fromEntries(ELEMENTS.map(e => [e, elementFlow(f, e)]))
      : { out: f }
    return { out, produce: {}, info: { in: unitTotal(f, env) } }
  },
})
