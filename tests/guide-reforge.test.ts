import Decimal from 'break_eternity.js'
import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import type { GuideCtx } from '../src/core/guide/types'

it('keeps the tutorial target aligned with actual first, repeat and legacy reforge eligibility', () => {
  for (const [reforges, legacy, threshold] of [[0, 0, 8e9], [1, 0, 1e9], [0, 1, 1e9]]) {
    const game = new Game()
    game.state.life.reforges = reforges
    game.state.flags['legacy.economy2'] = legacy
    const ctx: GuideCtx = { game, view: 'blueprint', fact: () => false,
      studio: { shapes: 0, hasCore: false, hasCircum: false, triSelected: false, selection: 0 } }
    const step = R.guide.must('g.grow')
    game.state.run.manaTotal = new Decimal(threshold - 1)
    expect(step.progress!(ctx)).toEqual({ cur: threshold - 1, max: threshold })
    expect(game.canReforge()).toBe(false)
    if (!reforges) expect(step.done(ctx)).toBe(false)
    game.state.run.manaTotal = new Decimal(threshold)
    expect(game.canReforge()).toBe(true)
    expect(step.done(ctx)).toBe(true)
  }
})
