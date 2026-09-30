import { defineNodeType, R } from '../../core/registry'
import { ELEMENTS, type ElementId } from '../../core/sigil/types'
import { flowTotal, scaleFlow, zeroFlow, type Flow, type NodeSolveResult, type PortDef } from '../../core/graph/types'
import type { NodeEnv } from '../../core/economy/types'
import { BAL } from './balance'

const sumInputs = (input: Record<string, Flow>): Flow => {
  const f = zeroFlow()
  for (const v of Object.values(input)) for (const e of ELEMENTS) f[e] += v[e]
  return f
}

/** Economy rate of a generator design: P × (10·P_total)^(k−1) × multipliers. */
export function generatorRates(env: NodeEnv): Flow {
  const a = env.analysis
  const out = zeroFlow()
  if (!a || a.kind !== 'generator') return out
  const boost = Math.max(1, 10 * a.total) ** (env.k - 1)
  const g = env.stats.get('output.mul')
  const ley = env.ley ?? 1
  for (const e of ELEMENTS) out[e] = a.output[e] * boost * g * ley * env.stats.get(`${e}.mul`)
  // Aether keeps its own economy: pentagon geometry × aether multipliers only.
  out.aether = a.output.aether * env.stats.get('aether.mul')
  return out
}

export function amplifierTerms(env: NodeEnv): { m: number; T: number } {
  const a = env.analysis
  if (!a || a.kind !== 'amplifier') return { m: 1, T: 0 }
  return { m: a.m, T: a.T * env.stats.get('ampT.mul') }
}

defineNodeType({
  id: 'sigil',
  nameKey: 'node.sigil',
  descKey: 'node.sigil.desc',
  icon: 'sigil',
  usesSlot: true,
  unlock: null,
  ports(_node, env): PortDef[] {
    const a = env.analysis
    if (!a) return []
    if (a.kind === 'amplifier') return [{ id: 'in', dir: 'in' }, { id: 'out', dir: 'out' }]
    return ELEMENTS.filter(e => a.output[e] > 0).map(e => ({ id: e, dir: 'out' as const, element: e as ElementId }))
  },
  solve(_node, input, env): NodeSolveResult {
    const a = env.analysis
    if (!a) return { out: {}, produce: {}, info: {} }
    if (a.kind === 'generator') {
      const r = generatorRates(env)
      const out: Record<string, Flow> = {}
      for (const e of ELEMENTS) if (a.output[e] > 0) out[e] = { ...zeroFlow(), [e]: r[e] }
      return { out, produce: {}, info: { total: flowTotal(r) } }
    }
    const inF = sumInputs(input)
    const tot = flowTotal(inF)
    const { m, T } = amplifierTerms(env)
    if (tot <= 0) return { out: { out: zeroFlow() }, produce: {}, info: { util: 0, m, T } }
    const outTot = Math.min(tot, T) * m + Math.max(0, tot - T)
    return { out: { out: scaleFlow(inF, outTot / tot) }, produce: {}, info: { util: Math.min(1, tot / Math.max(T, 1e-9)), m, T, in: tot, total: outTot } }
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
    let mana = 0
    for (const e of ELEMENTS) mana += f[e] * (R.resources.get(e)?.condense ?? 1)
    mana *= env.stats.get('condense.mul')
    // Aether passes through the condenser into storage.
    const produce: Record<string, number> = { mana }
    if (f.aether > 0) produce.aether = f.aether
    return { out: {}, produce, info: { in: flowTotal(f), mana } }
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
    const kinds = ELEMENTS.filter(e => f[e] > 1e-9).length
    const insight = flowTotal(f) * BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1)) * env.stats.get('insight.mul')
    return { out: {}, produce: { insight }, info: { in: flowTotal(f), insight, kinds } }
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
  solve(node, input) {
    const n = Math.max(2, Math.min(3, node.cfg?.n ?? 2))
    const w = Array.from({ length: n }, (_, i) => Math.max(0, node.cfg?.[`w${i + 1}`] ?? 1))
    const sw = w.reduce((a, b) => a + b, 0) || 1
    const f = sumInputs(input)
    const out: Record<string, Flow> = {}
    w.forEach((x, i) => { out[`o${i + 1}`] = scaleFlow(f, x / sw) })
    return { out, produce: {}, info: { in: flowTotal(f) } }
  },
})
