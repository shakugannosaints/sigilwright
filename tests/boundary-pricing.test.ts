import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { BOUNDARY_STUDIES } from '../src/content/economy/boundary-research'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'

const reference = JSON.parse(readFileSync(new URL('../docs/reviews/2026-10-12/whos-boundary-calibration/results.json', import.meta.url), 'utf8')) as {
  retiredResearchGranted: number
  replay: { seconds: number; rows: { id: string; targetSeconds: number; seconds: number; cost: Record<string, string> }[] }
}
afterEach(() => vi.restoreAllMocks())

describe('corrected preset boundary research pacing', () => {
  it('matches the ten-minute native payment replay with lawful ongoing investment', () => {
    const g = new Game()
    expect(reference.retiredResearchGranted).toBe(0)
    expect(reference.replay.rows.map(row => row.id)).toEqual(BOUNDARY_STUDIES)
    for (const row of reference.replay.rows) {
      const cost = g.researchCost(row.id)
      expect(Object.keys(cost).sort()).toEqual(['aether', 'insight'])
      for (const [currency, amount] of Object.entries(cost)) expect(amount.eq(row.cost[currency])).toBe(true)
      expect(Math.abs(row.seconds - row.targetSeconds)).toBeLessThan(2)
    }
    expect(reference.replay.seconds).toBeGreaterThan(595)
    expect(reference.replay.seconds).toBeLessThan(605)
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
