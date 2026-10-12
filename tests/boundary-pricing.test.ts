import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { BOUNDARY_STUDIES } from '../src/content/economy/boundary-research'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'

const reference = JSON.parse(readFileSync(new URL('../docs/reviews/2026-10-12/player-boundary-pricing/results.json', import.meta.url), 'utf8')) as {
  quotes: { id: string; targetSeconds: number; beforeRates: Record<string, string> }[]
}
afterEach(() => vi.restoreAllMocks())

describe('expert-save boundary research pacing', () => {
  it('funds the five fixed bills in about five minutes using each pre-purchase income', () => {
    const g = new Game()
    expect(reference.quotes.map(row => row.id)).toEqual(BOUNDARY_STUDIES)
    let total = 0
    for (const row of reference.quotes) {
      const cost = g.researchCost(row.id)
      expect(Object.keys(cost).sort()).toEqual(['aether', 'insight'])
      const times = Object.entries(cost).map(([currency, amount]) => amount.div(row.beforeRates[currency]).toNumber())
      // Both currencies follow the pacing budget; a scarce secondary currency
      // must not silently make a nominally short study unaffordable for hours.
      for (const seconds of times) expect(Math.abs(seconds / row.targetSeconds - 1)).toBeLessThan(.005)
      total += Math.max(...times)
    }
    expect(total).toBeGreaterThan(298)
    expect(total).toBeLessThan(302)
  })

  it('keeps the bill independent of current savings and production', () => {
    const g = new Game(), before = BOUNDARY_STUDIES.map(id => g.researchCost(id))
    vi.spyOn(g, 'produce', 'get').mockImplementation(() => { throw new Error('Pricing must not request income') })
    for (const currency of ['insight', 'aether']) g.state.res[currency] = new Decimal('1e400')
    for (const [i, id] of BOUNDARY_STUDIES.entries()) {
      const after = g.researchCost(id)
      for (const currency of Object.keys(after)) expect(after[currency].eq(before[i][currency])).toBe(true)
    }
  })

  it('deducts each payment in order and keeps paid research on reload without entering N0', () => {
    const g = new Game()
    g.state.ward = 6; g.state.flags.ending = 1
    g.state.research = R.research.all().filter(r => !r.retired && !r.disabled && !r.id.startsWith('r.ink.')
      && !BOUNDARY_STUDIES.includes(r.id as typeof BOUNDARY_STUDIES[number])).map(r => r.id)
    g.state.res.insight = new Decimal('1e246')
    g.state.res.aether = new Decimal('1e90')
    g.invalidate()
    for (const [i, id] of BOUNDARY_STUDIES.entries()) {
      for (const later of BOUNDARY_STUDIES.slice(i + 1)) expect(g.researchReady(later)).toBe(false)
      const cost = g.researchCost(id), before = { ...g.state.res }
      expect(g.research(id)).toBe(true)
      for (const [currency, amount] of Object.entries(cost)) expect(g.state.res[currency].eq(before[currency].sub(amount))).toBe(true)
    }
    expect(g.state.inkWorld).toBeUndefined()
    const reloaded = new Game(deserialize(serialize(g.state)))
    for (const id of BOUNDARY_STUDIES) {
      expect(reloaded.researchMaxed(id)).toBe(true)
      expect(reloaded.research(id)).toBe(false)
    }
    for (const currency of ['insight', 'aether']) expect(reloaded.state.res[currency].eq(g.state.res[currency])).toBe(true)
  })
})
