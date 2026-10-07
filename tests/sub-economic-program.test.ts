import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { EconomicSigils } from '../src/core/sigil/economy'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { Game, designP } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { generatorRates } from '../src/content/economy/nodes'
import { StatSheet } from '../src/core/stats/stats'
import { R } from '../src/core/registry'

const context = () => defaultContext({ capacity: 1000, precision: .01, wardTier: 6 })
function frame(child?: number): SigilDoc {
  let doc = emptyDoc()
  for (const [prim, p] of [
    ['tri', { cx: 0, cy: 0, R: .45, rot: 0 }], ['circle', { cx: 0, cy: 0, r: .45 }],
    ...(child ? [0, .1, .2].map(rot => ['sub', { did: child, cx: 0, cy: 0, r: .9, rot }]) : []),
  ] as [string, Record<string, number>][]) doc = addShape(doc, prim, p).doc
  return doc
}

describe('bounded Decimal sub-sigil programs', () => {
  it('sums every distinct parallel reference at every level', () => {
    const depth = 7, factor = 3 * .9 ** 2 * 3
    // Keep this vector-summing oracle below capacity; overload has separate coverage.
    const ctx = { ...context(), capacity: 1e6, ruleState: (id: string) => ['core.tri', 'core.sub'].includes(id) ? 'mastered' as const : 'unknown' as const,
      tune: (id: string, fallback: number) => id === 'core.sub.eff' ? 3 : fallback }
    const base = analyze(frame(), ctx).total
    const result = new EconomicSigils({ d1: { doc: frame(1) } }, ctx, depth, true).evaluate('d1')!
    const expected = new Decimal(factor).pow(depth + 1).sub(1).div(factor - 1).mul(base)
    expect(result.analysis.eta).toBe(1)
    expect(result.economy.total.div(expected).toNumber()).toBeCloseTo(1, 12)
  })
  it('agrees with normal production for a leaf, including its inscription', () => {
    const ctx = { ...context(), ins: { slots: 6, cap: 1.3, a: .08, p: .7, capRatio: .25 } }
    const doc = { ...frame(), ins: { text: 'ABBBBC' } }, geometric = analyze(doc, ctx)
    const result = new EconomicSigils({ d1: { doc } }, ctx, 3, false).evaluate('d1')!
    expect(result.economy.total.toNumber()).toBeCloseTo(geometric.total, 10)
    expect(result.economy.geometricFour.toNumber()).toBeCloseTo(geometric.geometricFour, 10)
  })

  it('makes a finite feedback loop equal to its finite explicit expansion', () => {
    const depth = 5, cycle = frame(1)
    const terminal = { ...cycle, shapes: cycle.shapes.map(s => s.prim === 'sub'
      ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r } } : s) }
    const docs = Object.fromEntries(Array.from({ length: depth + 1 }, (_, i) => [`d${i + 1}`, { doc: i === depth ? terminal : frame(i + 2) }]))
    const loop = new EconomicSigils({ d1: { doc: cycle } }, context(), depth, true).evaluate('d1')!
    const unfolded = new EconomicSigils(docs, context(), depth, false).evaluate('d1')!
    expect(loop.economy.total.div(unfolded.economy.total).toNumber()).toBeCloseTo(1, 12)
    expect(loop.economy.total.gt(new EconomicSigils({ d1: { doc: cycle } }, context(), depth, false).evaluate('d1')!.economy.total)).toBe(true)
  })

  it('does not count content aliases twice, including renamed cyclic children', () => {
    const root = frame(2)
    const duplicate = addShape(root, 'sub', { did: 3, cx: 0, cy: 0, r: .9, rot: 0 }).doc
    const docs = { d1: { doc: root }, d2: { doc: frame(2) }, d3: { doc: frame(3) } }
    const first = new EconomicSigils(docs, context(), 4, true).evaluate('d1')!
    const second = new EconomicSigils({ ...docs, d1: { doc: duplicate } }, context(), 4, true).evaluate('d1')!
    expect(first.economy.total.eq(second.economy.total)).toBe(true)
  })

  it('keeps deep economic outputs in Decimal before reaching a resource bank', () => {
    const ctx = { ...context(), tune: (k: string, fallback: number) => k === 'core.sub.eff' ? 1e25 : fallback }
    const result = new EconomicSigils({ d1: { doc: frame(1) } }, ctx, 20, true).evaluate('d1')!
    expect(result.economy.total.isFinite()).toBe(true)
    expect(result.economy.total.gt('1e308')).toBe(true)
    const stats = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), [])
    const flow = generatorRates({ stats, unit: new Decimal(1), aetherUnit: new Decimal(1), inv: 1, k: 1,
      analysis: { ...result.analysis, economy: result.economy } })
    expect(new Decimal(flow.fire).gt('1e308')).toBe(true)
  })

  it('does not inject economic depth into geometry quality or fixed trial scores', () => {
    const g = new Game(newState())
    g.state.ward = 3
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.invalidate()
    const leaf = g.createDesign('leaf', frame()), parent = g.createDesign('parent', frame(Number(leaf.slice(1))))
    const before = designP(g.analysisFor(parent)!)
    const trial = R.trials.all()[0].id
    const score = g.trialCheck(trial, g.state.designs[parent].doc)!.score
    const result = new EconomicSigils(g.state.designs, g.ctx(), 10, true).evaluate(parent)!
    expect(result.economy.total.gt(before)).toBe(true)
    expect(designP(g.analysisFor(parent)!)).toBe(before)
    expect(g.trialCheck(trial, g.state.designs[parent].doc)!.score).toBe(score)
  })
})
