import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { automaticUnityEnabled, STRATEGIES } from '../tools/simulator/strategy'
import { serialize, deserialize } from '../src/core/save/save'

describe('strategy uses earned automatic unity', () => {
  it('waits for real recovery authorization and uses it before advanced ley completion', () => {
    const g = new Game(); g.state.ward = 5; g.state.life.unities = 1
    g.state.flags['ability.ley'] = 1; g.state.flags['rebuild.u.ink'] = 3
    expect(automaticUnityEnabled(g, STRATEGIES.skilled)).toBe(false)
    g.state.upgrades['u.ink'] = 3; g.invalidate()
    delete g.state.flags['ability.ley']
    expect(automaticUnityEnabled(g, STRATEGIES.skilled)).toBe(true)
    const reloaded = new Game(deserialize(serialize(g.state)))
    expect(automaticUnityEnabled(reloaded, STRATEGIES.skilled)).toBe(true)
  })

  it('keeps early chapters, explicit disable, and alternative reset policies manual', () => {
    const g = new Game(); g.state.ward = 4; g.state.life.unities = 1
    expect(automaticUnityEnabled(g, STRATEGIES.skilled)).toBe(false)
    g.state.ward = 6; g.invalidate()
    expect(automaticUnityEnabled(g, STRATEGIES.skilled)).toBe(true)
    expect(automaticUnityEnabled(g, { ...STRATEGIES.skilled, automaticUnity: false })).toBe(false)
    for (const resetPolicy of ['short', 'peak'] as const)
      expect(automaticUnityEnabled(g, { ...STRATEGIES.skilled, resetPolicy })).toBe(false)
    // The real player's initial switch remains off; enabling is a strategy choice.
    expect(g.familiarEnabled('fam.unity')).toBe(false)
  })

  it('includes a cheap crown lane in the shared automatic bill, without forcing an expensive one', () => {
    const g = new Game(); g.state.ward = 5; g.state.life.unities = 1
    g.state.automation.unityTarget = 'u.law.aether'
    expect(g.prestigeTargets('unity')).toEqual(['u.law.aether', 'u.law.force'])
    g.state.upgrades['u.law.force'] = 3; g.invalidate()
    g.setFamiliarEnabled('fam.unity', true)
    expect(g.prestigeTargets('unity')).toEqual(['u.law.aether', 'u.law.force', 'u.law.crown'])
    const bill = g.prestigeTargets('unity').reduce((sum, id) => sum.add(g.upgradeCost(id)), g.upgradeCost('u.law.force').mul(0))
    expect(g.prestigeTargetCost('unity').eq(bill)).toBe(true)
    g.state.upgrades['u.law.crown'] = 3; g.invalidate()
    expect(g.prestigeTargets('unity')).toEqual(['u.law.aether', 'u.law.force'])
    g.state.automation.unityTarget = 'u.law.crown'
    expect(g.prestigeTargets('unity')).toEqual(['u.law.crown', 'u.law.force'])
    g.state.automation.unityTarget = 'u.law.force'; g.setFamiliarEnabled('fam.unity', false)
    expect(g.prestigeTargets('unity')).toEqual(['u.law.force'])
  })
})
