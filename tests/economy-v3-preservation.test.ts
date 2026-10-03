import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'

const root = 'docs/reviews/2026-10-03/growth-search-calibration/data'
const report = JSON.parse(gunzipSync(readFileSync(`${root}/skilled-growth-dt30.json.gz`)).toString())

describe('economy v3 preserves actual paid v2 production', () => {
  for (let ward = 1; ward <= 6; ward++) it(`preserves chapter ${ward} paid economy and drawings`, () => {
    const bytes = gunzipSync(readFileSync(`${root}/checkpoints/skilled-growth-dt30-ward${ward}.txt.gz`)).toString()
    const state = deserialize(bytes), originalResources = JSON.stringify(state.res), originalUpgrades = JSON.stringify(state.upgrades)
    const g = new Game(state), before = report.chapters.find((c: { ward: number }) => c.ward === ward)
    expect(g.rate('mana').gte(before.manaRate)).toBe(true)
    expect(g.rate('aether').gte(before.aetherRate)).toBe(true)
    expect(JSON.stringify(g.state.res)).toBe(originalResources)
    expect(JSON.stringify(g.state.upgrades)).toBe(originalUpgrades)
    expect(serialize(deserialize(serialize(g.state)))).toBe(serialize(g.state))
  }, 120_000)
})
