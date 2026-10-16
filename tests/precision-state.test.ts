import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { applyReset } from '../src/core/economy/reset'
import { newState } from '../src/core/economy/state'
import { serialize, deserialize } from '../src/core/save/save'

describe('permanent precision without read side effects', () => {
  it('reads cold geometry contexts without reconciling an old precision record', () => {
    const g = new Game()
    // An old, not-yet-reconciled ledger must still be safe for read-only views.
    g.state.life = { ...g.state.life, precisionBest: 1 }
    Object.freeze(g.state.life)
    const before = serialize(g.state)
    expect(g.precision()).toBe(.12)
    expect(g.ctx().precision).toBe(.12)
    g.geometryContextKey()
    g.invalidate('flow')
    expect(g.ctx().precision).toBe(.12)
    expect(serialize(g.state)).toBe(before)
  })

  it('records a paid drafting improvement before any observer reads it', () => {
    const g = new Game(), initial = g.state.life.precisionBest
    g.state.research.push('r.square')
    g.state.res.insight = new Decimal('1e200'); g.state.res.earth = new Decimal('1e200')
    g.invalidate()
    expect(g.research('r.precision')).toBe(true)
    expect(g.state.life.precisionBest).toBeLessThan(initial)
    expect(g.state.life.precisionBest).toBe(g.stats.get('precision'))
    const before = serialize(g.state)
    expect(g.ctx().precision).toBe(g.state.life.precisionBest)
    expect(serialize(g.state)).toBe(before)
  })

  it('records a paid star and retains its precision through all resets and save loading', () => {
    const g = new Game(), initial = g.state.life.precisionBest
    for (const id of ['s.dawn', 's.ward', 's.k1', 's.fine']) {
      g.state.res.stardust = g.starCost(id)
      expect(g.lightStar(id), id).toBe(true)
    }
    const learned = initial * .8
    expect(g.state.life.precisionBest).toBeCloseTo(learned, 12)
    for (const layer of ['reforge', 'ascend', 'unity'] as const) {
      applyReset(g.state, g.stats, layer); g.invalidate()
      expect(g.state.life.precisionBest).toBeCloseTo(learned, 12)
      expect(g.precision()).toBeCloseTo(learned, 12)
    }
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.state.life.precisionBest).toBeCloseTo(learned, 12)
    const before = serialize(loaded.state)
    loaded.ctx(); loaded.precision()
    expect(serialize(loaded.state)).toBe(before)
  })

  it('records the permanent precision rewrite when purchased', () => {
    const g = new Game(), initial = g.state.life.precisionBest
    g.state.life.unities = 2; g.invalidate()
    g.state.res.seal = g.upgradeCost('rw.fine')
    expect(g.buyUpgrade('rw.fine')).toBe(true)
    expect(g.state.life.precisionBest).toBeCloseTo(initial * .8, 12)
  })

  it('normalizes the initial record while retaining a better legacy floor', () => {
    expect(new Game().state.life.precisionBest).toBe(.12)
    const state = newState(); state.life.precisionBest = .035
    const g = new Game(state)
    expect(g.state.life.precisionBest).toBe(.035)
    g.state.research = []; g.state.stars = []; g.state.starHistory = []; g.invalidate()
    expect(g.precision()).toBe(.035)
    expect(g.state.life.precisionBest).toBe(.035)
  })
})
