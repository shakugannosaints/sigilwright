import Decimal from 'break_eternity.js'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'
import { ECONOMY_VERSION } from '../src/core/economy/state'

const checkpoint = (name: string, ward: number) => new Game(deserialize(gunzipSync(readFileSync(
  `docs/reviews/2026-10-06/late-chart-pricing/${name}/${ward === 4 ? 'entry' : `ward${ward}`}.txt.gz`,
)).toString()))

describe('economic baseline before amplifier redesign', () => {
  it('keeps geometric scores and existing amplifier laws while charts improve real bottlenecks', () => {
    const g = checkpoint('ordinary', 5)
    const id = g.state.blueprint.nodes.find(n => n.design && g.productionShape(n.design)?.kind === 'generator')!.design!
    const quality = g.productionShape(id)!.quality
    const follow = g.stats.get('amp.follow'), depth = g.stats.get('amp.chain')
    const amp = g.state.blueprint.nodes.find(n => n.design && g.productionShape(n.design)?.kind === 'amplifier')!.design!
    const before = g.analysisFor(amp)!
    g.state.stars = g.state.stars.filter(id => !(id in BAL.v8.starEconomy)); g.invalidate()
    const aether = g.stats.getD('aether.mul'), insight = g.stats.getD('insight.mul')
    g.state.stars.push(...Object.keys(BAL.v8.starEconomy)); g.invalidate()
    expect(g.stats.getD('aether.mul').div(aether).toNumber()).toBeCloseTo(64, 8)
    expect(g.stats.getD('insight.mul').div(insight).toNumber()).toBeCloseTo(16, 8)
    expect(g.productionShape(id)!.quality).toBe(quality)
    expect(g.analysisFor(amp)!.m).toBe(before.m)
    expect(g.analysisFor(amp)!.T).toBe(before.T)
    expect(g.stats.get('amp.follow')).toBe(follow)
    expect(g.stats.get('amp.chain')).toBe(depth)
  })

  it('does not sell an entire crown chart for the archived first ascension', () => {
    const g = new Game(); g.state.ward = 2; g.state.life.ascensions = 1
    g.state.res.crown = new Decimal(239657); g.invalidate()
    expect(g.lightAll('crown')).toBeGreaterThan(0)
    expect(g.state.stars.filter(id => R.stars.must(id).sky === 'crown')).toHaveLength(4)
    expect(g.starReady('c.dust')).toBe(true)
    expect(g.state.res.crown.lt(g.starCost('c.dust'))).toBe(true)
  })

  it.each(['ordinary', 'skilled', 'dense'])('%s preserves paid rights and save resources without recharging old chart prices', name => {
    const g = checkpoint(name, 5)
    const inventory = Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))
    const bought = { ...g.state.upgrades }, research = [...g.state.research]
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.state.economyVersion).toBe(ECONOMY_VERSION)
    expect(Object.fromEntries(Object.entries(loaded.state.res).map(([id, n]) => [id, n.toString()]))).toEqual(inventory)
    expect(loaded.state.upgrades).toEqual(bought); expect(loaded.state.research).toEqual(research)
    for (const id of loaded.state.starHistory) expect(loaded.starCost(id).lte(R.stars.must(id).rebuildCost ?? R.stars.must(id).cost)).toBe(true)
    expect(serialize(deserialize(serialize(loaded.state)))).toBe(serialize(loaded.state))
  })
})
