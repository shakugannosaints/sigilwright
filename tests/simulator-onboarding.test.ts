import { describe, expect, it } from 'vitest'
import { runSim } from '../tools/simulator/sim'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'

describe('simulator manual altar placement', () => {
  it('earns the unlock, places and connects an altar on the shared decision clock', () => {
    const play = (dt: number) => {
      let unlocked = Infinity, placed = Infinity, insightEarned = false
      const result = runSim({ maxHours: 1 / 6, dt, decideEvery: 30, onTick: g => {
        if (g.isUnlocked('node', 'altar')) unlocked = Math.min(unlocked, g.state.life.playTime)
        if (g.state.blueprint.nodes.some(n => n.type === 'altar')) placed = Math.min(placed, g.state.life.playTime)
        if (g.state.res.insight.gt(0)) insightEarned = true
      } })
      expect(unlocked).toBeLessThan(Infinity)
      expect(placed).toBeGreaterThanOrEqual(unlocked)
      expect(placed % 30).toBe(0)
      expect(result.game.state.blueprint.nodes.filter(n => n.type === 'altar')).toHaveLength(1)
      expect(insightEarned).toBe(true)
      expect(result.game.hasResearch('r.square')).toBe(true)
      expect(result.game.state.life.playTime).toBe(600)
      return result.game
    }
    const coarse = play(30), fine = play(5)
    expect(coarse.state.research).toEqual(fine.state.research)
    expect(coarse.state.upgrades).toEqual(fine.state.upgrades)
    for (const id of Object.keys(coarse.state.res)) {
      const a = coarse.state.res[id], b = fine.state.res[id]
      expect(a.sub(b).abs().div(a.abs().max(1)).lte('1e-10'), id).toBe(true)
    }
  })

  it('explores tool-ready curios in ward I instead of waiting for their catalogue group', () => {
    const g = new Game()
    g.state.research.push('r.hex', 'r.segment', 'r.star', 'r.square'); g.invalidate()
    const result = runSim({ start: serialize(g.state), expert: true, maxHours: 5 / 3600, dt: 5, decideEvery: 5 })
    expect(result.game.state.ward).toBe(1)
    for (const key of ['web', 'cube', 'seven', 'eightfold', 'lotus'])
      expect(result.game.state.named[`named.c.${key}`], key).toBeGreaterThan(0)
  })
})
