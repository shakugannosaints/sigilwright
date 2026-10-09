import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { curioRewardSummary } from '../src/ui/curio'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { setLocale } from '../src/i18n'

afterEach(() => { vi.restoreAllMocks(); setLocale('zh-CN') })
const funded = () => {
  const g = new Game(newState())
  g.state.res.insight = new Decimal('1e210')
  return g
}

describe('optional atlas purchases', () => {
  it('quotes every public entry at the following stage scale and keeps majors more expensive', () => {
    const g = funded()
    for (const n of R.named.all().filter(n => !n.hidden)) {
      expect(g.namedPurchaseCost(n.id)!.insight.gt(0), n.id).toBe(true)
    }
    for (const quote of BAL.atlasPurchase.insight) expect(new Decimal(quote.major).gt(quote.curio)).toBe(true)
    for (const [id, price] of [['named.seed', '1e55'], ['named.golden', '1e122'],
      ['named.reuleaux', '1e145'], ['named.yantra', '1e207'], ['named.c.lotus', '1e35'],
      ['named.c.pentcusp', '1e137'], ['named.c.hourglass', '1e206']]) {
      expect(g.namedPurchaseCost(id)!.insight.eq(price), id).toBe(true)
    }
    expect(g.namedPurchaseCost('named.gauss')).toBeUndefined()
    expect(g.purchaseNamed('named.gauss')).toBe(false)
    expect(g.purchaseNamed('missing')).toBe(false)
  })

  it('deducts the fixed cost, grants major benefits and cannot charge again after reload', () => {
    const g = funded(), id = 'named.seed', event = vi.fn()
    const cost = g.namedPurchaseCost(id)!.insight
    g.state.res.insight = cost.mul(2)
    const before = g.stats.get('output.mul')
    g.bus.on('named:found', event)
    expect(g.purchaseNamed(id)).toBe(true)
    expect(g.state.res.insight.eq(cost)).toBe(true)
    expect(g.stats.get('output.mul')).toBeCloseTo(before * 1.25)
    expect(event).toHaveBeenCalledTimes(1)
    expect(g.purchaseNamed(id)).toBe(false)
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.purchaseNamed(id)).toBe(false)
    expect(loaded.state.res.insight.eq(cost)).toBe(true)
  })

  it('requires native tools and sufficient funds without partial changes', () => {
    const g = funded(), before = g.state.res.insight.toString()
    expect(g.purchaseNamed('named.golden')).toBe(false)
    expect(g.state.res.insight.toString()).toBe(before)
    expect(g.state.named['named.golden']).toBeUndefined()
    g.state.res.insight = new Decimal(1)
    expect(g.purchaseNamed('named.seed')).toBe(false)
    expect(g.state.res.insight.eq(1)).toBe(true)
  })

  it('preserves dormant upgrade floors and never replays skipped instant rewards', () => {
    const g = funded(), id = 'named.c.web', event = vi.fn()
    g.state.research.push('r.hex', 'r.segment'); g.invalidate()
    g.bus.on('named:found', event)
    expect(g.purchaseNamed(id)).toBe(true)
    const floor = R.named.must(id).minor!.reward.floor!
    expect(event.mock.calls[0][0].reward.floor.skipped).toBe('locked')
    expect(g.curioFloors()[floor.up]).toBe(floor.lv)
    const loaded = new Game(deserialize(serialize(g.state)))
    const grant = vi.spyOn(loaded, 'grantCurio')
    loaded.state.ward = 2; loaded.invalidate(); loaded.applyCurioFloors()
    expect(loaded.state.upgrades[floor.up]).toBe(floor.lv)
    expect(loaded.purchaseNamed(id)).toBe(false)
    expect(grant).not.toHaveBeenCalled()
  })

  it('skips unavailable burst rewards once and drawing a bought figure cannot pay again', () => {
    const g = funded(), id = 'named.c.beads', event = vi.fn()
    g.bus.on('named:found', event)
    expect(g.purchaseNamed(id)).toBe(true)
    expect(event.mock.calls[0][0].reward.burst.skipped).toBe('locked')
    const grant = vi.spyOn(g, 'grantCurio')
    g.notice(g.analyzeDoc(R.named.must(id).sample!()))
    expect(grant).not.toHaveBeenCalled()
  })

  it('supports ley curios only after opening the map and retains discovery flags', () => {
    const g = funded(), id = 'c.ltrio', event = vi.fn()
    expect(g.purchaseNamed(id, true)).toBe(false)
    g.state.ward = 5; g.state.research.push('r.ley'); g.invalidate()
    g.bus.on('ley:named', event)
    expect(g.namedPurchaseCost(id, true)!.insight.eq('1e174')).toBe(true)
    expect(g.purchaseNamed(id, true)).toBe(true)
    expect(g.state.flags[`ley.${id}`]).toBe(1)
    expect(event).toHaveBeenCalledTimes(1)
    expect(new Game(deserialize(serialize(g.state))).purchaseNamed(id, true)).toBe(false)
  })
})

describe('concise curio descriptions', () => {
  it.each(['zh-CN', 'en-US'] as const)('keeps reward amounts and links the settlement definitions in %s', locale => {
    setLocale(locale)
    for (const reward of Object.values(BAL.curio)) {
      const text = curioRewardSummary(reward)
      expect(text).not.toMatch(/\{\w+\}/)
      if ('burst' in reward) expect(glossaryParts(text).some(p => p.entry?.id === 'curio.burst')).toBe(true)
      if ('cut' in reward) expect(glossaryParts(text).some(p => p.entry?.id === 'curio.cut')).toBe(true)
      if ('floor' in reward) expect(glossaryParts(text).some(p => p.entry?.id === 'curio.floor')).toBe(true)
    }
    expect(GLOSSARY.find(e => e.id === 'curio.burst')!.body).toMatch(locale === 'zh-CN' ? /不会补发/ : /no later payout/)
  })
})
