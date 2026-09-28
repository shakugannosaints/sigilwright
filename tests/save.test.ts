import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, exportDesign, exportSave, importDesign, importSave, serialize } from '../src/core/save/save'
import { wouldCycle } from '../src/core/graph/solve'
import { runSim } from '../tools/simulator/sim'

describe('save', () => {
  const { game } = runSim({ maxHours: 0.5 })
  it('round-trips every Decimal field', () => {
    const back = deserialize(serialize(game.state))
    for (const [k, v] of Object.entries(game.state.res)) expect(back.res[k].eq(v)).toBe(true)
    for (const f of ['manaTotal', 'insightTotal'] as const) {
      expect(back.run[f]).toBeInstanceOf(Decimal)
      expect(back.run[f].eq(game.state.run[f])).toBe(true)
    }
    for (const f of ['manaTotal', 'stardustTotal'] as const) {
      expect(back.life[f]).toBeInstanceOf(Decimal)
      expect(back.life[f].eq(game.state.life[f])).toBe(true)
    }
    expect(back.designOrder).toEqual(game.state.designOrder)
    expect(back.blueprint.nodes.length).toBe(game.state.blueprint.nodes.length)
  })
  it('loads into a running game', () => {
    const g = new Game(importSave(exportSave(game.state)))
    const before = g.state.run.manaTotal
    g.tick(1)
    g.simulate(120)
    expect(g.state.run.manaTotal.gte(before)).toBe(true)
  })
  it('round-trips design share codes', () => {
    const id = game.state.designOrder[0]
    const d = game.state.designs[id]
    const back = importDesign(exportDesign(d.name, d.doc))
    expect(back.name).toBe(d.name)
    expect(back.doc.shapes.length).toBe(d.doc.shapes.length)
  })
  it('rejects malformed input with an exception', () => {
    expect(() => importSave('SW1.@@@')).toThrow()
    expect(() => importDesign('nonsense')).toThrow()
  })
})

describe('blueprint', () => {
  it('connects a placed design to the condenser and produces mana', () => {
    const { game } = runSim({ maxHours: 0.25 })
    const g = new Game(deserialize(serialize(game.state)))
    const m0 = g.state.res.mana
    g.simulate(60)
    expect(g.state.res.mana.gt(m0)).toBe(true)
    expect(g.rate('mana')).toBeGreaterThan(0)
  })
  it('detects cycles', () => {
    const g = new Game()
    g.state.research.push('r.splitter')
    g.state.flags.altar = 1
    const a = g.addNode('splitter', 0, 0)!
    const b = g.addNode('splitter', 200, 0)!
    expect(a && b).toBeTruthy()
    g.connect(a, 'o1', b, 'in')
    expect(wouldCycle(g.state.blueprint, b, a)).toBe(true)
    expect(wouldCycle(g.state.blueprint, a, b)).toBe(false)
  })
})
