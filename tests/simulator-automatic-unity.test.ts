import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { automaticUnityEnabled, STRATEGIES } from '../tools/simulator/strategy'
import { serialize, deserialize } from '../src/core/save/save'

describe('strategy uses earned automatic unity', () => {
  it('waits for the real recovery authorization and the chosen ley capability', () => {
    const g = new Game(); g.state.ward = 5; g.state.life.unities = 1
    g.state.flags['ability.ley'] = 1; g.state.flags['rebuild.u.ink'] = 3
    expect(automaticUnityEnabled(g, STRATEGIES.skilled)).toBe(false)
    g.state.upgrades['u.ink'] = 3; g.invalidate()
    delete g.state.flags['ability.ley']
    expect(automaticUnityEnabled(g, STRATEGIES.skilled)).toBe(false)
    g.state.flags['ability.ley'] = 1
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
})
