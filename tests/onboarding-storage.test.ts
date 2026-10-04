import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import type { GuideCtx } from '../src/core/guide/types'

const ctx = (game: Game, fact: GuideCtx['fact'] = () => false): GuideCtx => ({ game, view: 'blueprint', fact,
  studio: { shapes: 0, hasCore: false, hasCircum: false, triSelected: false, selection: 0 } })

describe('element storage and manual altar onboarding', () => {
  it('unlocks at the same threshold without placing a node or duplicating an existing altar', () => {
    const g = new Game()
    g.state.life.manaTotal = new Decimal(BAL.altarUnlockMana - 1); g.checkUnlocks()
    expect(g.isUnlocked('node', 'altar')).toBe(false)
    g.state.life.manaTotal = new Decimal(BAL.altarUnlockMana); g.checkUnlocks()
    expect(g.isUnlocked('node', 'altar')).toBe(true)
    expect(g.state.blueprint.nodes.some(n => n.type === 'altar')).toBe(false)
    expect(R.guide.must('g.addAltar').done(ctx(g))).toBe(false)
    expect(g.addNode('altar', 400, 350)).toBeTruthy()
    g.checkUnlocks()
    expect(g.state.blueprint.nodes.filter(n => n.type === 'altar')).toHaveLength(1)
    expect(R.guide.must('g.addAltar').done(ctx(g))).toBe(true)
    expect(R.guide.must('g.altar').done(ctx(g))).toBe(false)
  })
  it('teaches storage before connecting and directs placement from the canvas to the visible palette item', () => {
    const steps = R.guide.all().map(s => s.id)
    expect(steps.indexOf('g.flow')).toBe(steps.indexOf('g.storage') + 1)
    expect(steps.indexOf('g.addAltar')).toBe(steps.indexOf('g.mana') + 1)
    const g = new Game(), storage = R.guide.must('g.storage'), placement = R.guide.must('g.addAltar')
    expect(storage.tip?.(ctx(g))?.anchor).toBe('stored-elements')
    expect(storage.done(ctx(g))).toBe(false)
    expect(storage.done(ctx(g, f => f === 'ack:g.storage'))).toBe(true)
    expect(placement.tip?.(ctx(g))?.anchor).toBe('blueprint-canvas')
    expect(placement.tip?.(ctx(g, f => f === 'altar-palette'))?.anchor).toBe('add-altar')
    g.state.research.push('r.square')
    expect(placement.done(ctx(g))).toBe(true)
  })
  it('accumulates unconnected elements and starts insight only after the player adds and connects the altar', () => {
    const g = new Game()
    const did = g.createDesign('教程阵图', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 1, rot: 0 }).doc)
    const generator = g.addNode('sigil', 0, 0, did)!
    g.tick(1)
    expect(g.state.res.fire.gt(0)).toBe(true)
    g.state.life.manaTotal = new Decimal(BAL.altarUnlockMana); g.checkUnlocks()
    const altar = g.addNode('altar', 350, 200)!
    const input = R.nodes.must('altar').ports(g.state.blueprint.nodes.find(n => n.id === altar)!, g.nodeEnv(g.state.blueprint.nodes.find(n => n.id === altar)!)).find(p => p.dir === 'in')!
    expect(g.connect(generator, 'fire', altar, input.id)).toBeTruthy()
    g.tick(1)
    expect(g.state.res.insight.gt(0)).toBe(true)
    expect(R.guide.must('g.altar').done(ctx(g))).toBe(true)
  })
})
