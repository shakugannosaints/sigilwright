import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { applyReset } from '../src/core/economy/reset'
import { deserialize, serialize } from '../src/core/save/save'
import { LEY_DEEPENING, LEY_REWRITE, LEY_STARS, LEY_STUDIES, leyPurchaseCost, leyPurchaseDecision,
  leyPurchaseTargets, observeLeyPurchases, type LeyPurchaseReceipt, type LeyPurchaseTarget } from '../tools/audits/ley-campaign-purchases'
import { leyStrategyCandidates, leyStrategyContextKey } from '../tools/simulator/ley-strategy'

const game = () => {
  const g = new Game(); g.state.ward = 5; g.state.research.push('r.ley'); g.invalidate()
  return g
}
const exactResearch = (g: Game, id: string) => {
  Object.assign(g.state.res, g.researchCost(id))
  expect(g.research(id), id).toBe(true)
}
const exactStar = (g: Game, id: string) => {
  if (g.state.stars.includes(id)) return
  for (const parent of R.stars.must(id).requires) exactStar(g, parent)
  g.state.res[g.starCurrency(id)] = g.starCost(id)
  expect(g.lightStar(id), id).toBe(true)
}

describe('paid ley campaign policy', () => {
  it('opens families by chapter milestones and raises finite strength caps after actual commissions', () => {
    const g = game(), before = serialize(g.state)
    expect(leyPurchaseTargets(g).map(t => t.id)).toEqual(['r.ley.tangent'])
    expect(serialize(g.state)).toBe(before)
    g.state.research.push('r.ley2'); g.invalidate()
    expect(leyPurchaseTargets(g).filter(t => LEY_STUDIES.includes(t.id)).map(t => t.id)).toEqual(LEY_STUDIES.slice(0, 2))
    expect(leyPurchaseTargets(g).some(t => t.id === LEY_DEEPENING)).toBe(false)
    g.state.research.push('r.amp.10'); g.invalidate()
    expect(leyPurchaseTargets(g).find(t => t.id === LEY_DEEPENING)?.target).toBe(1)
    g.state.ward = 6; g.invalidate()
    expect(leyPurchaseTargets(g).find(t => t.id === LEY_DEEPENING)?.target).toBe(2)
    for (let i = 0; i < 6; i++) g.state.flags[`album.${i}.3`] = 1
    expect(leyPurchaseTargets(g).find(t => t.id === LEY_DEEPENING)?.target).toBe(5)
    expect(leyPurchaseTargets(g).find(t => t.id === LEY_REWRITE)?.target).toBe(3)
  })

  it('uses a bounded funding quote for first abilities and earned cash plus actual use for strength', () => {
    const g = game(), first = leyPurchaseTargets(g)[0]
    expect(leyPurchaseDecision(g, first, 601, false).buy).toBe(false)
    expect(leyPurchaseDecision(g, first, 600, false).buy).toBe(true)
    expect(leyPurchaseDecision(g, { ...first, required: true }, Infinity, false).buy).toBe(true)
    for (const id of LEY_STUDIES) exactResearch(g, id)
    const deep: LeyPurchaseTarget = { kind: 'research', id: LEY_DEEPENING, target: 1, cashOnly: true, requiresUse: true, required: false }
    expect(leyPurchaseDecision(g, deep, 0, true).buy).toBe(false)
    Object.assign(g.state.res, leyPurchaseCost(g, deep))
    expect(leyPurchaseDecision(g, deep, 0, false).buy).toBe(false)
    expect(leyPurchaseDecision(g, deep, 0, true).buy).toBe(true)
    expect(g.research(LEY_DEEPENING)).toBe(true)
    expect(leyPurchaseDecision(g, deep, 0, true).buy).toBe(false)
  })

  it('completion orders new research and the full star parent chain before the chart, without forcing strength levels', () => {
    const g = game(), targets = leyPurchaseTargets(g, true)
    const acquired = new Set<string>(g.state.research)
    for (const target of targets) {
      const def = target.kind === 'research' ? R.research.must(target.id) : target.kind === 'star' ? R.stars.must(target.id) : undefined
      for (const parent of def?.requires ?? []) expect(acquired.has(parent), `${target.id}: ${parent}`).toBe(true)
      if (target.kind === 'star') for (const research of R.stars.must(target.id).requiresResearch ?? []) expect(acquired.has(research)).toBe(true)
      acquired.add(target.id)
    }
    expect(LEY_STARS.every(id => acquired.has(id))).toBe(true)
    expect(targets.filter(t => [LEY_DEEPENING, LEY_REWRITE].includes(t.id)).every(t => !t.required && t.target === 1)).toBe(true)
  })

  it('records real exact bills for all eight new purchase types and invalidates geometry after payment', () => {
    const g = game(), receipts: LeyPurchaseReceipt[] = [], release = observeLeyPurchases(g, r => receipts.push(r))
    const points = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, x: 0, y: 0, gen: i < 2 }))
    const before = leyStrategyContextKey(g)
    expect(leyStrategyCandidates(g, points).flatMap(c => c.families)).toEqual([])
    expect(g.research('r.ley.tangent')).toBe(false)
    expect(receipts).toEqual([])
    for (const id of [...LEY_STUDIES, LEY_DEEPENING]) exactResearch(g, id)
    for (const id of LEY_STARS) exactStar(g, id)
    g.state.res.seal = g.upgradeCost(LEY_REWRITE)
    expect(g.buyUpgrade(LEY_REWRITE)).toBe(true)
    expect(receipts.map(r => r.id)).toEqual([...LEY_STUDIES, LEY_DEEPENING, ...LEY_STARS, LEY_REWRITE])
    for (const receipt of receipts) {
      expect(receipt.success).toBe(true); expect(receipt.level).toBe(1)
      for (const currency of Object.keys(receipt.cost)) {
        expect(receipt.before[currency].eq(receipt.cost[currency])).toBe(true)
        expect(receipt.after[currency].eq(0)).toBe(true)
      }
    }
    expect(leyStrategyContextKey(g)).not.toBe(before)
    expect(leyStrategyCandidates(g, points).some(c => c.spellcraftRelations > 0)).toBe(true)
    release()
  })

  it('keeps unresolvable Decimal deltas truthful and captures paid star restoration after a real reset', () => {
    const g = game(), receipts: LeyPurchaseReceipt[] = []
    observeLeyPurchases(g, r => receipts.push(r))
    for (const id of LEY_STUDIES) exactResearch(g, id)
    for (const currency of Object.keys(g.researchCost(LEY_DEEPENING))) g.state.res[currency] = new Decimal('1e1000000')
    expect(g.research(LEY_DEEPENING)).toBe(true)
    const deep = receipts.at(-1)!
    for (const currency of Object.keys(deep.cost)) {
      expect(deep.cost[currency].gt(0)).toBe(true)
      expect(deep.before[currency].eq(deep.after[currency])).toBe(true)
      expect(deep.after[currency].eq(deep.before[currency].sub(deep.cost[currency]))).toBe(true)
    }
    for (const id of LEY_STARS) exactStar(g, id)
    applyReset(g.state, g.stats, 'unity'); g.invalidate()
    expect(g.state.stars).not.toContain(LEY_STARS[0])
    expect(g.researchLevel(LEY_DEEPENING)).toBe(1)
    for (const id of LEY_STARS) exactStar(g, id)
    expect(receipts.filter(r => r.restoration).map(r => r.id)).toEqual(LEY_STARS)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.leyCtx().spellcraft).toEqual(g.leyCtx().spellcraft)
    expect(leyStrategyContextKey(restored)).toBe(leyStrategyContextKey(g))
  })
})
