import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { computeSummary, summariesFor } from '../src/ui/blueprint/librarySummaries'
import { R } from '../src/core/registry'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
let game: typeof import('../src/ui/runtime')['game']
let embeddable: typeof import('../src/ui/studio/Tools')['embeddable']
let subarrayRate: typeof import('../src/ui/studio/Tools')['subarrayRate']
let subarrayTarget: typeof import('../src/ui/studio/Tools')['subarrayTarget']
beforeAll(async () => { ({ game } = await import('../src/ui/runtime')); ({ embeddable, subarrayRate, subarrayTarget } = await import('../src/ui/studio/Tools')) })
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const ring = () => addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
const warmSave = (name: string, doc = triangle(), id?: string) => {
  const a = game.analyzeDoc(doc, id)
  expect(game.rememberDraftAnalysis(doc, id, a, game.geometryContextKey(), game.designsKey())).toBe(true)
  if (id) { game.saveDesign(id, doc, name); return id }
  return game.createDesign(name, doc)
}
let previous: typeof game.state
beforeEach(() => { previous = game.state; game.state = new Game().state; game.invalidate() })
afterEach(() => { game.state = previous; game.invalidate(); vi.restoreAllMocks() })
afterAll(() => vi.unstubAllGlobals())

it('offers a just-saved solved generator before background library summaries arrive, without solving in the picker', () => {
  const id = warmSave('新子阵')
  expect(summariesFor(game).current(game, id)).toBeUndefined()
  const solve = vi.spyOn(game, 'analyzeDoc'), production = vi.spyOn(game, 'productionShape')
  expect(embeddable()).toContainEqual({ id, did: Number(id.slice(1)), name: '新子阵' })
  expect(subarrayRate(id)).toBeUndefined()
  expect(solve).not.toHaveBeenCalled(); expect(production).not.toHaveBeenCalled()
  solve.mockRestore(); production.mockRestore()
})

it.each(['recursive', 'overlap'])('matches blueprint delivery for %s geometry without solving from the picker', mode => {
  game.state.ward = 6
  game.state.research = R.research.all().map(r => r.id).filter(id => id !== 'r.ley')
  game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  game.state.flags['legacy.subDepth'] = 10; game.invalidate()
  let doc = triangle()
  if (mode === 'overlap') for (let i = 1; i < 10; i++) doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .6 - i * .02, rot: i * .025 }).doc
  const id = warmSave(mode, doc)
  if (mode === 'recursive') {
    doc = addShape(doc, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc
    warmSave(mode, doc, id)
  }
  const cache = summariesFor(game), summary = computeSummary(game, { id, key: cache.key(game, id) })
  expect(cache.accept(game, summary)).toBe(true)
  expect(Number(summary.analysis.economy!.total)).not.toBeCloseTo(Object.values(summary.analysis.output).reduce((n, v) => n + v, 0), 6)
  const node = { id: 'picker-rate', type: 'sigil', design: id, x: 0, y: 0 }
  const solved = R.nodes.must('sigil').solve(node, {}, game.nodeEnv(node))
  const expected = Object.values(solved.out).reduce((n, f) => n.add(game.flowTotalD(f)), game.flowTotalD(undefined))
  const solve = vi.spyOn(game, 'analyzeDoc'), production = vi.spyOn(game, 'productionShape')
  expect(subarrayRate(id)!.div(expected).toNumber()).toBeCloseTo(1, 12)
  expect(solve).not.toHaveBeenCalled(); expect(production).not.toHaveBeenCalled()
  game.state.upgrades['u.capacity'] = (game.state.upgrades['u.capacity'] ?? 0) + 1; game.invalidate()
  expect(subarrayRate(id)).toBeUndefined()
})
it('uses the saved revision when editing changes between generator and amplifier', () => {
  const id = warmSave('源阵'), cache = summariesFor(game)
  cache.accept(game, computeSummary(game, { id, key: cache.key(game, id) }))
  warmSave('增幅阵', ring(), id)
  expect(embeddable().some(d => d.id === id)).toBe(false)
  warmSave('恢复源阵', triangle(), id)
  expect(embeddable()).toContainEqual({ id, did: Number(id.slice(1)), name: '恢复源阵' })
})
it('keeps unresolved drawings, amplifiers and prohibited self references out of the list', () => {
  const id = warmSave('母阵')
  warmSave('增幅阵', ring())
  game.createDesign('未解算', triangle(), undefined, true)
  expect(embeddable()).toHaveLength(1)
  expect(embeddable(id)).toEqual([])
  game.saveDesign(id, triangle(), undefined, true)
  expect(embeddable()).toEqual([])
})
it('does not use stale geometry after the analysis context changes', () => {
  const id = warmSave('源阵')
  game.state.upgrades['u.capacity'] = 1; game.invalidate()
  expect(embeddable().some(d => d.id === id)).toBe(false)
  const cache = summariesFor(game)
  cache.accept(game, computeSummary(game, { id, key: cache.key(game, id) }))
  expect(embeddable().some(d => d.id === id)).toBe(true)
})

it('shows the actual placement target when a previous selection is unavailable, without solving', () => {
  const first = warmSave('同名阵图'), second = warmSave('同名阵图')
  const solve = vi.spyOn(game, 'analyzeDoc'), production = vi.spyOn(game, 'productionShape')
  expect(subarrayTarget(Number(second.slice(1)))?.id).toBe(second)
  expect(subarrayTarget(99999)?.id).toBe(first)
  expect(subarrayTarget(Number(second.slice(1)), second)?.id).toBe(first)
  expect(solve).not.toHaveBeenCalled(); expect(production).not.toHaveBeenCalled()
})

it('offers the current design as an identifiable target only after cyclic references unlock', () => {
  const id = warmSave('B'), did = Number(id.slice(1))
  expect(subarrayTarget(did, id)).toBeUndefined()
  game.state.research.push('r.sub.cycle'); game.invalidate()
  warmSave('B', triangle(), id)
  expect(subarrayTarget(did, id)).toEqual({ id, did, name: 'B' })
})
