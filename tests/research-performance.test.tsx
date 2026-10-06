import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { projectProgress } from '../src/content/economy/projects'
import { albumCheck } from '../src/content/economy/chapter6'
import { Projects } from '../src/ui/codex/Projects'
import { game } from '../src/ui/runtime'
import { goalComplete, goalStatus } from '../src/core/economy/goals'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
afterAll(() => vi.unstubAllGlobals())

function chapterSix() {
  const g = new Game()
  g.state.ward = 6
  g.state.research = R.research.all().filter(r => (r.levels ?? 1) === 1).map(r => r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  for (let i = 0; i < 12; i++) g.createDesign(`作品 ${i}`, addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .1 + i * .02 }).doc)
  g.invalidate()
  return g
}

afterEach(() => vi.restoreAllMocks())
describe('chapter six research performance', () => {
  it('reads earned project progress without evaluating the drawing library or funding', () => {
    const g = chapterSix()
    const solve = vi.spyOn(g, 'analyzeDoc')
    const savedSolve = vi.spyOn(g, 'analysisFor')
    const funding = vi.spyOn(g, 'goalFunding')
    const projects = R.projects.all().filter(p => p.chapter === 6)
    const started = performance.now()
    for (let i = 0; i < 4; i++) projects.forEach(p => projectProgress(g, p))
    console.info('project progress', { ms: performance.now() - started, analyses: solve.mock.calls.length })
    expect(solve.mock.calls.length).toBe(0)
    expect(savedSolve.mock.calls.length).toBe(0)
    expect(funding.mock.calls.length).toBe(0)
    g.state.flags['album.0.3'] = 1
    expect(projectProgress(g, projects[0])).toEqual({ complete: true, fraction: 1 })
  })

  it('does not solve saved designs while rendering collapsed research projects', () => {
    const previous = game.state
    try {
      game.state = chapterSix().state
      game.invalidate()
      const solve = vi.spyOn(game, 'analyzeDoc')
      const savedSolve = vi.spyOn(game, 'analysisFor')
      const started = performance.now()
      const html = renderToStaticMarkup(<Projects onPick={() => undefined} />)
      console.info('collapsed research', { ms: performance.now() - started, analyses: solve.mock.calls.length })
      expect(html).toContain('阶段工程')
      expect(html).toContain('子阵工作台')
      expect(html).not.toContain('查看子阵引用层级')
      expect(solve.mock.calls.length).toBe(0)
      expect(savedSolve.mock.calls.length).toBe(0)
    } finally { game.state = previous; game.invalidate() }
  })
  it('selects an uncompleted album goal cheaply while preserving the full readiness check', () => {
    const g = chapterSix()
    const goal = { kind: 'album' as const, id: '', slot: 0, stage: 3 }
    g.state.automation.queue = [goal]
    const solve = vi.spyOn(g, 'analysisFor')
    expect(g.activeGoal()).toEqual(goal)
    expect(solve.mock.calls.length).toBe(0)
    expect(goalStatus(g, goal).ready).toBe(false)
    expect(solve.mock.calls.length).toBeGreaterThan(0)
    g.state.flags['album.0.3'] = 1
    expect(g.activeGoal()).toBeUndefined()
  })
  it('agrees with settled completion for all registered project goal kinds', () => {
    const g = chapterSix()
    const goals = R.projects.all().flatMap(p => p.goals)
    for (const goal of goals) expect(goalComplete(g, goal)).toBe(goalStatus(g, goal).complete)
    g.state.flags['album.0.3'] = 1
    g.state.upgrades['u.ink'] = 4
    for (const goal of [{ kind: 'upgrade' as const, id: 'u.ink', level: 3 }, { kind: 'album' as const, id: '', slot: 0, stage: 3 }, { kind: 'star' as const, id: 's.force' }])
      expect(goalComplete(g, goal)).toBe(goalStatus(g, goal).complete)
  })
  it('keeps cached album checks equal to fresh analysis after drawing and rule edits', () => {
    const g = chapterSix(), did = g.state.designOrder[0]
    const actions = [() => undefined,
      () => g.saveDesign(did, addShape(g.state.designs[did].doc, 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc),
      () => { g.state.rules['st.incircle'] = 'aware'; g.invalidate('stats') },
    ]
    for (const action of actions) {
      action()
      const cached = albumCheck(g, did, 0, 3)
      const spy = vi.spyOn(g, 'analysisFor').mockImplementation(id => g.state.designs[id] ? g.analyzeDoc(g.state.designs[id].doc, id) : undefined)
      try { expect(albumCheck(g, did, 0, 3)).toEqual(cached) } finally { spy.mockRestore() }
    }
  })
})
