import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'

const load = (name: string, ward: number) => new Game(deserialize(gunzipSync(readFileSync(
  `docs/reviews/2026-10-06/chapter4-pacing/data/${name}/${ward === 4 ? 'entry' : 'ward5'}.txt.gz`,
)).toString()))

describe('late chapter chart purchase and recovery budgets', () => {
  it.each(['ordinary', 'skilled', 'dense'])('%s cannot prepay either new chart with entry funds and an immediate reforge', name => {
    for (const ward of [4, 5]) {
      const g = load(name, ward), sky = ward === 4 ? 'IV' : 'V'
      const total = R.stars.all().filter(s => s.sky === sky).length
      expect(g.lightAll(sky)).toBeLessThan(total)
      g.reforge(); g.lightAll(sky)
      expect(g.state.stars.filter(id => R.stars.must(id).sky === sky).length).toBeLessThan(total)
    }
  })

  it('keeps new chapter price ranges above the preceding chart', () => {
    for (const [before, after] of [['III', 'IV'], ['IV', 'V']]) {
      const older = R.stars.all().filter(s => s.sky === before).reduce((a, s) => Decimal.max(a, s.cost), new Decimal(0))
      const newer = R.stars.all().filter(s => s.sky === after).reduce((a, s) => Decimal.min(a, s.cost), new Decimal(Infinity))
      expect(newer.gte(older.mul(100))).toBe(true)
    }
  })

  it('protects a funded new star in the existing goal queue before an upper reset', () => {
    const g = load('ordinary', 4), id = 's4.arc'
    g.setAutomation({ queue: [{ kind: 'star', id }] })
    g.state.res.stardust = g.starCost(id)
    expect(g.automationProtected('ascend')).toBe(true)
    expect(g.automationProtected('unity')).toBe(true)
    g.runGoalQueue()
    expect(g.state.stars).toContain(id)
    expect(g.activeGoal()).toBeUndefined()
  })

  it.each(['s4.growth', 's5.lines2', 's5.slot2'])('%s follows its useful research while paid restoration remains available', id => {
    const g = load('ordinary', 4), star = R.stars.must(id)
    g.state.ward = star.sky === 'V' ? 5 : 4
    g.state.stars.push(...star.requires)
    g.state.res.stardust = g.starCost(id)
    expect(g.starReady(id)).toBe(false)
    expect(g.lightStar(id)).toBe(false)
    g.state.research.push(...star.requiresResearch!)
    expect(g.lightStar(id)).toBe(true)
    g.state.stars = g.state.stars.filter(x => x !== id)
    g.state.research = g.state.research.filter(x => !star.requiresResearch!.includes(x))
    expect(g.starReady(id)).toBe(true)
    expect(g.starCost(id).lte(star.rebuildCost!)).toBe(true)
  })

  it('preserves paid prices, effects and cheap restoration through save/load and unity', () => {
    const g = load('ordinary', 4)
    g.state.ward = 5
    const ids = R.stars.all().filter(s => s.sky === 'IV' || s.sky === 'V').map(s => s.id)
    for (const id of ids) {
      g.state.stars.push(id); g.state.starHistory.push(id)
      g.state.starCosts[id] = new Decimal(R.stars.must(id).rebuildCost!)
    }
    g.invalidate()
    const before = ['stardust.mul', 'crown.mul', 'seal.mul'].map(stat => g.stats.getD(stat))
    const restored = new Game(deserialize(serialize(g.state)))
    before.forEach((value, i) => expect(restored.stats.getD(['stardust.mul', 'crown.mul', 'seal.mul'][i]).eq(value)).toBe(true))
    for (const id of ids) expect(restored.starCost(id).eq(g.state.starCosts[id])).toBe(true)
    // V is still cleared by unity, IV permanently retained after entering V.
    restored.state.run.manaTotal = new Decimal('1e130'); restored.bestCurveP = () => 2
    expect(restored.unify().gt(0)).toBe(true)
    for (const id of ids) expect(restored.starCost(id).lte(R.stars.must(id).rebuildCost!)).toBe(true)
  })
})
