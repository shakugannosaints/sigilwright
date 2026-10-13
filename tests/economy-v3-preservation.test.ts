import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { independentProduction, Decimal } from '../tools/audits/manual-economy-model'

const root = 'docs/reviews/2026-10-03/growth-search-calibration/data'
const report = JSON.parse(gunzipSync(readFileSync(`${root}/skilled-growth-dt30.json.gz`)).toString())

describe('historical v2 paid-right migration under current production rules', () => {
  for (let ward = 1; ward <= 6; ward++) it(`preserves chapter ${ward} paid economy and drawings`, () => {
    const bytes = gunzipSync(readFileSync(`${root}/checkpoints/skilled-growth-dt30-ward${ward}.txt.gz`)).toString()
    const raw = JSON.parse(bytes)
    const state = deserialize(bytes), originalResources = JSON.stringify(state.res), originalUpgrades = JSON.stringify(state.upgrades), drawings = JSON.stringify(state.designs)
    const g = new Game(state), before = report.chapters.find((c: { ward: number }) => c.ward === ward)
    // Historical rates predate core-overlap and recursive area-load. Preserve
    // paid rights and independently verify current delivery, rather than freezing
    // the old geometry/economic mistakes into a migration production floor.
    expect(g.stats.getD('output.mul').gte(g.state.flags['legacy.chapterOutput'] ?? 1)).toBe(true)
    for (const [id, level] of Object.entries(raw.upgrades)) expect(g.state.upgrades[id], id).toBeGreaterThanOrEqual(level as number)
    const independent = independentProduction(g)
    for (const id of ['mana', 'aether']) {
      const actual = g.rate(id), expected = independent[id] ?? new Decimal(0)
      expect(actual.sub(expected).abs().div(actual.abs().max(1)).toNumber(), id).toBeLessThan(1e-9)
      if (new Decimal(id === 'mana' ? before.manaRate : before.aetherRate).gt(0)) expect(actual.gt(0), id).toBe(true)
    }
    expect(JSON.stringify(g.state.designs)).toBe(drawings)
    expect(JSON.stringify(g.state.res)).toBe(originalResources)
    expect(JSON.stringify(g.state.upgrades)).toBe(originalUpgrades)
    expect(serialize(deserialize(serialize(g.state)))).toBe(serialize(g.state))
  }, 120_000)
})
