import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import type { GuideCtx } from '../src/core/guide/types'
import { clearGuideFacts, guideFact, hasGuideFact } from '../src/ui/guide/facts'

it('introduces stage projects before the first research and completes only when expanded', () => {
  clearGuideFacts()
  const game = new Game()
  const ctx: GuideCtx = { game, view: 'codex', fact: hasGuideFact,
    studio: { shapes: 0, hasCore: false, hasCircum: false, triSelected: false, selection: 0 } }
  const projects = R.guide.must('g.projects')
  expect(projects.order).toBeLessThan(R.guide.must('g.research').order)
  expect(projects.tip!(ctx)?.anchor).toBe('stage-projects')
  expect(projects.done(ctx)).toBe(false)
  guideFact('ack:g.projects')
  expect(projects.done(ctx)).toBe(false)
  guideFact('projects-open')
  expect(projects.done(ctx)).toBe(true)
  clearGuideFacts()
})

it('skips the introduction for players who have already researched', () => {
  const game = new Game()
  game.state.research.push('r.square')
  const ctx: GuideCtx = { game, view: 'codex', fact: () => false,
    studio: { shapes: 0, hasCore: false, hasCircum: false, triSelected: false, selection: 0 } }
  expect(R.guide.must('g.projects').done(ctx)).toBe(true)
})
