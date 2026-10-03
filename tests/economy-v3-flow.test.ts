import Decimal from 'break_eternity.js'
import { buildFeatures, buildFeaturesUncached } from '../src/core/sigil/features'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { zeroFlow, addFlow, scaleFlow } from '../src/core/graph/types'
import { StatSheet } from '../src/core/stats/stats'
import { defaultContext, analyze } from '../src/core/sigil/analyze'
import { graduationHex } from '../src/content/testing/graduationPresets'
import { generatorRates } from '../src/content/economy/nodes'
import { Game } from '../src/core/economy/game'

describe('extreme delivery keeps independent channel scales', () => {
  it.each(['ee1000', 'eee20'])('uses raw channels to retain small coefficients beside %s', magnitude => {
    const g = new Game(), stats = g.stats, getD = stats.getD.bind(stats)
    stats.getD = id => id === 'fire.mul' ? new Decimal(magnitude) : getD(id)
    const units = g.flowUnit(), a = analyze(graduationHex(1), defaultContext())
    expect(units.unit.eq(1)).toBe(true)
    const flow = generatorRates({ stats, k: 1, ...units,
      analysis: { ...a, kind: 'generator', output: { ...a.output, fire: 2, water: 3 } } })
    expect(new Decimal(flow.water).eq(3)).toBe(true)
    expect(new Decimal(scaleFlow(addFlow(flow, flow), 4).water).eq(24)).toBe(true)
    expect(new Decimal(flow.fire).isFinite()).toBe(true)
    expect(new Decimal(flow.fire).gte(magnitude)).toBe(true)
  })
  it('reuses only exact immutable geometry across economic and method contexts', () => {
    const doc = graduationHex(2), ctx = defaultContext({ precision: .02 })
    const first = buildFeatures(doc, ctx), raw = buildFeaturesUncached(doc, ctx)
    expect(first.points).toEqual(raw.points)
    first.applied.add('st.fake'); first.cores.push({ id: 'fake' } as never)
    const next = buildFeatures(doc, defaultContext({ precision: .02, capacity: 1000, tune: (_k, f) => f * 4 }))
    expect(next.applied.size).toBe(0); expect(next.cores).toEqual([])
    expect(next.points).toEqual(raw.points)
    doc.shapes[0].p.R = .4
    expect(buildFeatures(doc, ctx).points).toEqual(buildFeaturesUncached(doc, ctx).points)
    expect(buildFeatures(graduationHex(2), ctx).points).toEqual(raw.points)
    const coarser = defaultContext({ precision: .7 })
    expect(buildFeatures(doc, coarser).points).toEqual(buildFeaturesUncached(doc, coarser).points)
  })
  it.each(['1e1000000', 'ee6'])('retains small ordinary channels beside %s', magnitude => {
    const stats = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), [])
    const getD = stats.getD.bind(stats)
    stats.getD = id => id === 'fire.mul' ? new Decimal(magnitude) : getD(id)
    const a = analyze(graduationHex(1), defaultContext())
    const flow = generatorRates({ stats, k: 1, unit: new Decimal(magnitude), aetherUnit: new Decimal(1), inv: 0,
      analysis: { ...a, kind: 'generator', output: { ...a.output, fire: 2, water: 3 } } })
    expect(new Decimal(flow.water).gt(0)).toBe(true)
    expect(new Decimal(flow.water).mul(magnitude).toNumber()).toBeCloseTo(3, 6)
    const scaled = scaleFlow(addFlow(flow, flow), 4)
    expect(new Decimal(scaled.water).mul(magnitude).toNumber()).toBeCloseTo(24, 6)
    expect(new Decimal(scaled.fire).eq(16)).toBe(true)
  })
  it('fuses material with a multiplier beyond native floating point without losing the channel', () => {
    const stats = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), [])
    const getD = stats.getD.bind(stats)
    stats.getD = id => id === 'steam.mul' ? new Decimal('1e1000000') : getD(id)
    const f = R.nodes.must('fusion').solve({ id: 'f', type: 'fusion', x: 0, y: 0 },
      { in: { ...zeroFlow(), fire: 10, water: 10 } }, { stats, k: 1, unit: new Decimal(1), aetherUnit: new Decimal(1), inv: 1 })
    expect(new Decimal(f.out.out.steam).eq('1e1000001')).toBe(true)
    expect(new Decimal(f.out.out.fire).eq(0)).toBe(true)
  })
})
