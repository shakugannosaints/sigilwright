import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'

const load = (f: string) => new Game(deserialize(readFileSync(f, 'utf8')))

describe('R15 · bulk buying', () => {
  it('buyUpgradeN buys up to n levels and stops when unaffordable', () => {
    const g = new Game()
    g.state.res.mana = new Decimal(1e6)
    const n = g.buyUpgradeN('u.ink', 10)
    expect(n).toBe(10)
    expect(g.state.upgrades['u.ink']).toBe(10)
    g.state.res.mana = new Decimal(0)
    expect(g.buyUpgradeN('u.ink', 10)).toBe(0)
  })

  it('upgradeBulk prices exact counts and the affordable maximum', () => {
    const g = new Game()
    const c0 = g.upgradeCost('u.ink', 0), c1 = g.upgradeCost('u.ink', 1), c2 = g.upgradeCost('u.ink', 2)
    expect(g.upgradeBulk('u.ink', 3).cost.eq(c0.add(c1).add(c2))).toBe(true)
    g.state.res.mana = c0.add(c1).add(c2.div(2))
    const p = g.upgradeBulk('u.ink', 'max')
    expect(p.k).toBe(2)
    expect(p.cost.eq(c0.add(c1))).toBe(true)
  })

  it('bulk counts respect the level cap', () => {
    const g = new Game()
    const capped = R.upgrades.all().find(u => u.max !== undefined && u.max > 1 && u.visible(g.state))
    if (!capped) return
    expect(g.upgradeBulk(capped.id, 100).k).toBe(capped.max)
  })

  it('buyCapped fills capped upgrades only, cheapest first', () => {
    const g = load('tests/fixtures/sim/ch4_120h.txt')
    const ids = R.upgrades.all().filter(u => u.group === 'workshop' && u.visible(g.state)).map(u => u.id)
    const capped = ids.filter(id => R.upgrades.must(id).max !== undefined)
    for (const id of capped) g.state.upgrades[id] = 0
    const free = Object.fromEntries(ids.filter(id => R.upgrades.must(id).max === undefined).map(id => [id, g.state.upgrades[id] ?? 0]))
    g.state.res.mana = new Decimal('1e300')
    expect(g.buyCapped(ids)).toBeGreaterThan(0)
    for (const id of capped) expect(g.upgradeMaxed(id)).toBe(true)
    for (const [id, L] of Object.entries(free)) expect(g.state.upgrades[id] ?? 0).toBe(L)
  })

  it('lightAll lights every affordable ready star of a sky, prerequisites first', () => {
    const g = new Game()
    g.state.res.stardust = new Decimal('1e300')
    const n = g.lightAll('I')
    const skyI = R.stars.all().filter(s => (s.sky ?? 'I') === 'I')
    expect(n).toBe(skyI.length)
    expect(g.starsReady('I')).toEqual([])
  })
})

describe('R15 · seals are permanent', () => {
  it('ascension keeps seals', () => {
    const g = load('tests/fixtures/sim/ch4_120h.txt')
    g.state.res.seal = new Decimal(7)
    R.prestige.must('ascend').apply(g.state, g.stats)
    expect(g.state.res.seal.toNumber()).toBe(7)
    expect(g.state.res.stardust.toNumber()).toBe(0)
  })

  it('restores seals lost by older saves exactly once', () => {
    const raw = deserialize(readFileSync('tests/fixtures/sim/ch4_120h.txt', 'utf8'))
    // Reprice this historical fixture's synthetic lifetime budget for the current
    // rewrite table; the migration invariant is a single refund of unspent rights.
    const quote = new Game(raw)
    let receipt = new Decimal(0)
    for (const u of R.upgrades.all()) if (u.currency === 'seal') for (let l = 0; l < (raw.upgrades[u.id] ?? 0); l++) receipt = receipt.add(quote.upgradeCost(u.id, l))
    raw.life.sealTotal = receipt.mul(2).add(100)
    delete raw.flags['fix.seals']
    raw.res.seal = new Decimal(0)
    const g = new Game(raw)
    let spent = new Decimal(0)
    for (const u of R.upgrades.all()) if (u.currency === 'seal') for (let l = 0; l < (g.state.upgrades[u.id] ?? 0); l++) spent = spent.add(g.upgradeCost(u.id, l))
    const due = g.state.life.sealTotal.sub(spent).floor()
    expect(due.gt(0)).toBe(true)
    expect(g.state.res.seal.eq(due)).toBe(true)
    expect(g.state.flags['fix.seals']).toBe(1)
    // Spending afterwards is respected: a reload does not top the balance back up.
    g.state.res.seal = new Decimal(0)
    const g2 = new Game(deserialize(serialize(g.state)))
    expect(g2.state.res.seal.toNumber()).toBe(0)
  })
})
