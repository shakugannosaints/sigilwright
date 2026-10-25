import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { finishSteps } from '../src/core/steps'
import { generatorRates, amplifierCapacity } from '../src/content/economy/nodes'
import { copyRecommendation, recommendSigils, RECOMMENDATION_LIMIT, RECOMMENDATION_SHAPES, type RecommendationTarget } from '../src/ui/codex/recommendationEngine'

const graduated = gunzipSync(readFileSync(new URL('../docs/reviews/2026-10-20/amplifier-campaign/data/ordinary-graduated.txt.gz', import.meta.url))).toString()

describe('capacity-aware native recommendations', () => {
  it('spends the starting capacity on producing cores, including before rays are unlocked', () => {
    const g = new Game(), before = serialize(g.state)
    const best = finishSteps(recommendSigils(g, { kind: 'generator', elements: ['fire'] })).candidates[0]
    expect(g.isUnlocked('prim', 'ray')).toBe(false)
    expect(best.load / best.capacity).toBeGreaterThan(.9)
    expect(Number(best.rates.fire)).toBeGreaterThan(2.5)
    expect(serialize(g.state)).toBe(before)
  })

  it.each<RecommendationTarget>([
    { kind: 'generator', elements: ['fire'] },
    { kind: 'generator', elements: ['fire', 'water'] },
    { kind: 'amplifier' },
  ])('fills a graduated capacity with real, independently editable production: %j', target => {
    const g = new Game(deserialize(graduated)), before = serialize(g.state)
    const result = finishSteps(recommendSigils(g, target, undefined, { candidates: RECOMMENDATION_LIMIT, ms: 30_000 }))
    const best = result.candidates[0]
    expect(g.ctx().capacity).toBe(355)
    expect(best.load / best.capacity).toBeGreaterThan(.98)
    expect(best.efficiency).toBeGreaterThan(.8)
    expect(best.doc.shapes.length).toBeGreaterThan(80)
    expect(best.doc.shapes.length).toBeLessThanOrEqual(RECOMMENDATION_SHAPES)
    expect(result.tested).toBeLessThanOrEqual(RECOMMENDATION_LIMIT)
    expect(serialize(g.state)).toBe(before)
    const id = copyRecommendation(g, result, 0, 'capacity regression')!
    const native = g.productionShape(id)!, env = { stats: g.stats, k: g.stats.get('k'), analysis: native, ...g.flowUnit() }
    const geometry = g.peekGeometryAnalysis(id)!
    expect(geometry.features.active).toHaveLength(best.doc.shapes.length)
    expect(geometry.load).toBe(best.load)
    expect(geometry.capacity).toBe(best.capacity)
    expect(geometry.eta).toBe(best.efficiency)
    if (target.kind === 'generator') {
      const flow = generatorRates(env)
      for (const e of target.elements) {
        expect(g.produceUnit(e).mul(flow[e]).eq(best.rates[e]!)).toBe(true)
        // More than ten times the old fixed-template recommendation in this save.
        expect(g.produceUnit(e).mul(flow[e]).gt(e === 'water' ? '8.02e143' : '8.69e144')).toBe(true)
      }
    } else {
      expect(native.m).toBe(best.m)
      expect(amplifierCapacity(env).eq(best.throughput)).toBe(true)
      expect(best.m).toBeGreaterThan(1_000)
      expect(best.score).toBeGreaterThan(88.8)
    }
  }, 30_000)
})
