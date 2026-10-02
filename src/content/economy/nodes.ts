import { defineNodeType, R } from '../../core/registry'
import { ELEMENTS, type ElementId } from '../../core/sigil/types'
import { scaleFlow, zeroFlow, type Flow, type NodeSolveResult, type PortDef } from '../../core/graph/types'
import type { NodeEnv } from '../../core/economy/types'
import { BAL } from './balance'

const sumInputs = (input: Record<string, Flow>): Flow => {
  const f = zeroFlow()
  for (const v of Object.values(input)) for (const e of ELEMENTS) f[e] += v[e]
  return f
}

/** Flow total in flow units (element channels are in units already; aether is raw). */
export const unitTotal = (f: Flow, env: NodeEnv): number => ELEMENTS.reduce((sum, e) => e === 'aether' ? sum : sum + f[e], 0) +
  (env.aetherUnit ? env.aetherUnit.mul(f.aether).div(env.unit).min('1e300').toNumber() : f.aether * env.inv)

/** Generator rate: per-element P × logarithmic four-element resonance × economy multipliers. */
export function generatorRates(env: NodeEnv): Flow {
  const a = env.analysis
  const out = zeroFlow()
  if (!a || a.kind !== 'generator') return out
  // Resonance reads the geometric total: the ring inscription stays a flat, capped multiplier.
  const boost = 1 + Math.max(0, env.k - 1) * Math.log2(1 + a.geometricFour / 10)
  const g = env.stats.getD('output.mul')
  const ley = env.ley ?? 1
  for (const e of ELEMENTS) {
    if (e === 'aether' || !(a.output[e] > 0)) continue
    // output.mul × element mul, expressed in flow units (exact for any magnitude).
    out[e] = a.output[e] * boost * ley * g.mul(env.stats.getD(`${e}.mul`)).div(env.unit).toNumber()
  }
  // Aether keeps its own economy (raw units): pentagon geometry × aether multipliers only.
  out.aether = env.stats.getD('aether.mul').div(env.aetherUnit ?? 1).mul(a.output.aether * ley).toNumber()
  return out
}

export function amplifierTerms(env: NodeEnv): { m: number; T: number } {
  const a = env.analysis
  if (!a || a.kind !== 'amplifier') return { m: 1, T: 0 }
  // T in flow units.
  return { m: a.m, T: a.T * env.stats.getD('ampT.mul').mul(env.stats.getD('output.mul')).div(env.unit).toNumber() }
}

defineNodeType({
  id: 'sigil',
  nameKey: 'node.sigil',
  descKey: 'node.sigil.desc',
  icon: 'sigil',
  usesSlot: true,
  unlock: null,
  ports(node, env): PortDef[] {
    const a = env.analysis
    if (!a) return []
    if (a.kind === 'amplifier') return [{ id: 'in', dir: 'in' }, ...(node.cfg?.separate === 1
      ? ELEMENTS.map(e => ({ id: e, dir: 'out' as const, element: e }))
      : [{ id: 'out', dir: 'out' as const }])]
    return ELEMENTS.filter(e => a.output[e] > 0).map(e => ({ id: e, dir: 'out' as const, element: e as ElementId }))
  },
  solve(node, input, env): NodeSolveResult {
    const a = env.analysis
    if (!a) return { out: {}, produce: {}, info: {} }
    if (a.kind === 'generator') {
      const r = generatorRates(env)
      const out: Record<string, Flow> = {}
      for (const e of ELEMENTS) if (a.output[e] > 0) out[e] = { ...zeroFlow(), [e]: r[e] }
      return { out, produce: {}, info: { total: unitTotal(r, env) } }
    }
    const inF = sumInputs(input)
    const tot = unitTotal(inF, env)
    const { m, T } = amplifierTerms(env)
    const ordinary = ELEMENTS.reduce((sum, e) => e === 'aether' ? sum : sum + inF[e], 0)
    const raw = env.unit.mul(ordinary).add(env.aetherUnit ? env.aetherUnit.mul(inF.aether) : inF.aether)
    const capacity = env.stats.getD('ampT.mul').mul(env.stats.getD('output.mul')).mul(a.T)
    // One shared Decimal budget also works when the independent aether scale is
    // hundreds of orders below the four-element scale.
    const factor = raw.gt(0) ? capacity.div(raw).min(1).mul(m - 1).add(1).toNumber() : 1
    const amplified = scaleFlow(inF, factor)
    const outTot = tot * factor
    const out = node.cfg?.separate === 1
      ? Object.fromEntries(ELEMENTS.map(e => [e, { ...zeroFlow(), [e]: amplified[e] }]))
      : { out: amplified }
    return { out, produce: {}, info: { util: Math.min(1, tot / Math.max(T, 1e-9)), m, T, in: tot, total: outTot } }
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
    let mana = 0
    for (const e of ELEMENTS) mana += f[e] * (R.resources.get(e)?.condense ?? 1) * (e === 'aether' && !env.aetherUnit ? env.inv : 1)
    // Aether passes through the condenser into storage.
    const produce: Record<string, number> = { mana }
    if (f.aether > 0) produce.aether = f.aether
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
    const kinds = ELEMENTS.filter(e => f[e] > (e === 'aether' && !env.aetherUnit ? 1e-9 : 1e-9 * env.inv)).length
    // Insight in flow units; the game applies the unit and insight.mul.
    const tot = unitTotal(f, env)
    const factor = BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1))
    const insight = (env.aetherUnit ? ELEMENTS.reduce((sum, e) => e === 'aether' ? sum : sum + f[e], 0) : tot) * factor
    return { out: {}, produce: { insight, ...(env.aetherUnit ? { 'insight.aether': f.aether * factor } : {}) }, info: { in: tot, insight, kinds } }
  },
})

defineNodeType({
  id: 'splitter',
  nameKey: 'node.splitter',
  descKey: 'node.splitter.desc',
  icon: 'splitter',
  usesSlot: false,
  unlock: 'r.splitter',
  ports: node => {
    const n = Math.max(2, Math.min(3, node.cfg?.n ?? 2))
    return [{ id: 'in', dir: 'in' }, ...Array.from({ length: n }, (_, i) => ({ id: `o${i + 1}`, dir: 'out' as const }))]
  },
  solve(node, input, env) {
    const n = Math.max(2, Math.min(3, node.cfg?.n ?? 2))
    const w = Array.from({ length: n }, (_, i) => Math.max(0, node.cfg?.[`w${i + 1}`] ?? 1))
    const sw = w.reduce((a, b) => a + b, 0) || 1
    const f = sumInputs(input)
    const out: Record<string, Flow> = {}
    w.forEach((x, i) => { out[`o${i + 1}`] = scaleFlow(f, x / sw) })
    return { out, produce: {}, info: { in: unitTotal(f, env) } }
  },
})
