import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'

// D-126: upgrades paid in a resource whose income they multiply must have a falling
// effect/cost elasticity, or buying-to-affordability compounds within a single run.
describe('in-run feedback stays bounded', () => {
  const g = new Game()
  const ids = ['u.aff.fire', 'u.aff.earth', 'u.aff.water', 'u.aff.wind', 'u.steam', 'u.magma', 'u.thunder', 'u.dust']
  it.each(ids)('%s elasticity falls with level', id => {
    const u = R.upgrades.must(id)
    expect(u.growth2 ?? 1).toBeGreaterThan(1)
    const eff = id.startsWith('u.aff') ? BAL.up.affinity.eff : BAL.ch2.up.fused.eff
    // d ln(effect) / d ln(cost) between consecutive levels
    const el = (L: number) => Math.log10(eff) / (g.upgradeCost(id, L + 1).log10().toNumber() - g.upgradeCost(id, L).log10().toNumber())
    expect(el(100)).toBeLessThan(0.1)
    expect(el(100)).toBeLessThan(el(5))
  })
})
