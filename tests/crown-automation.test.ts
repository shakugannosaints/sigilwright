import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'

function ready() {
  const g = new Game()
  g.state.ward = 4
  g.state.life.unities = 1
  g.state.life.ascensions = 1
  g.state.stars = ['s2.gate']
  g.state.run.manaTotal = new Decimal('1e100')
  g.state.res.crown = new Decimal('1e8')
  g.state.automation.ascendTarget = 'gain'
  for (const f of R.familiars.all()) g.setFamiliarEnabled(f.id, false)
  g.invalidate()
  return g
}

describe('independent crown purchase and ascension switches', () => {
  it.each([[false, false], [true, false], [false, true], [true, true]])('purchase=%s, ascend=%s', (purchase, ascend) => {
    const g = ready()
    expect(g.automaticResetReady('ascend')).toBe(true)
    g.setFamiliarEnabled('fam.crown', purchase)
    g.setFamiliarEnabled('fam.ascend', ascend)
    g.runFamiliars()
    expect((g.state.upgrades['u.crown.force'] ?? 0) > 0).toBe(purchase)
    expect(g.state.life.ascensions).toBe(ascend ? 2 : 1)
  })

  it('restores purchased crown levels with ascension disabled', () => {
    const g = ready()
    g.state.flags['rebuild.u.crown.force'] = 3
    g.setFamiliarEnabled('fam.crown', true)
    g.runFamiliars()
    expect(g.state.upgrades['u.crown.force']).toBeGreaterThanOrEqual(3)
    expect(g.state.life.ascensions).toBe(1)
  })

  it.each([true, false])('preserves the old combined preference %s when loading', enabled => {
    const g = ready()
    delete g.state.familiars['fam.crown']
    g.state.familiars['fam.ascend'] = enabled
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.familiarEnabled('fam.crown')).toBe(enabled)
    expect(loaded.familiarEnabled('fam.ascend')).toBe(enabled)
  })

  it('retains an explicitly separated preference across reloads', () => {
    const g = ready()
    g.setFamiliarEnabled('fam.crown', true)
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.familiarEnabled('fam.crown')).toBe(true)
    expect(loaded.familiarEnabled('fam.ascend')).toBe(false)
  })

  it('starts both switches disabled and unlocks purchases only after unity', () => {
    const g = new Game()
    expect(g.familiarEnabled('fam.crown')).toBe(false)
    expect(g.familiarEnabled('fam.ascend')).toBe(false)
    expect(g.hasGrant(R.familiars.must('fam.crown').grant)).toBe(false)
    g.state.life.unities = 1
    expect(g.hasGrant(R.familiars.must('fam.crown').grant)).toBe(true)
  })
})
