import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { Decimal, fmt, fmtMul, mulText, setNumberFormat, tidyNums } from '../src/core/math/format'
import { Game } from '../src/core/economy/game'
import { deserialize } from '../src/core/save/save'
import { R } from '../src/core/registry'

describe('R12 · one notation everywhere', () => {
  afterEach(() => setNumberFormat('standard'))
  it('multiplier texts follow the chosen notation', () => {
    setNumberFormat('scientific')
    expect(mulText(1.3, 200)).toMatch(/^×\d(\.\d+)?e\d+$/)
    expect(fmt(1.98e22)).toBe('1.98e22')
    expect(fmtMul(new Decimal('4.84e24'))).toBe('×4.84e24')
    expect(tidyNums(mulText(1.3, 200))).toBe(mulText(1.3, 200))
    setNumberFormat('chinese')
    expect(mulText(1.3, 200)).not.toMatch(/Sp|Sx|e/)
    setNumberFormat('standard')
    expect(mulText(1.3, 200)).toMatch(/[A-Za-z]+$/)
  })
  it('the upgrade effect and price of one row use the same notation', () => {
    setNumberFormat('scientific')
    const g = new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))
    for (const u of R.upgrades.all()) {
      const L = g.state.upgrades[u.id] ?? 0
      const show = u.show(Math.max(L, 41))
      const text = tidyNums(`${show.cur} ${show.next}`)
      expect(text, u.id).not.toMatch(/\d(K|M|B|T|Qa|Qi|Sx|Sp|Oc|No|Dc)\b/)
    }
  })
})

describe('R12 · element familiar', () => {
  it('a stardust star wakes 元灵, which buys element upgrades', () => {
    const g = new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))
    const star = R.stars.must('s2.aff')
    expect(star.grants).toContain('familiar.element')
    expect(star.requires).toEqual(['s2.fused'])
    if (!g.state.stars.includes('s2.aff')) g.state.stars.push('s2.aff')
    expect(g.hasGrant('familiar.element')).toBe(true)
    const els = R.upgrades.all().filter(u => u.group === 'element' && u.visible(g.state) && !g.upgradeMaxed(u.id))
    expect(els.length).toBeGreaterThan(0)
    for (const f of R.familiars.all()) if (f.id !== 'fam.element') g.state.familiars[f.id] = false
    g.invalidate()
    const before = Object.fromEntries(els.map(u => [u.id, g.state.upgrades[u.id] ?? 0]))
    for (const u of els) g.state.res[u.currency] = g.upgradeCost(u.id).mul(1e6)
    g.tick(1)
    const bought = els.filter(u => (g.state.upgrades[u.id] ?? 0) > before[u.id])
    expect(bought.length).toBeGreaterThan(0)
  })
  it('the toggle pauses it', () => {
    const g = new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))
    if (!g.state.stars.includes('s2.aff')) g.state.stars.push('s2.aff')
    g.state.familiars['fam.element'] = false
    const els = R.upgrades.all().filter(u => u.group === 'element' && u.visible(g.state) && !g.upgradeMaxed(u.id))
    const before = els.map(u => g.state.upgrades[u.id] ?? 0)
    for (const u of els) g.state.res[u.currency] = g.upgradeCost(u.id).mul(1e6)
    // Other familiars may still act; only element upgrades must stay put.
    for (const f of R.familiars.all()) if (f.id !== 'fam.element') g.state.familiars[f.id] = false
    g.tick(1)
    expect(els.map(u => g.state.upgrades[u.id] ?? 0)).toEqual(before)
  })
})
