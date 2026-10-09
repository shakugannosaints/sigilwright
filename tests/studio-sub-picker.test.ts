import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { computeSummary, summariesFor } from '../src/ui/blueprint/librarySummaries'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
let game: typeof import('../src/ui/runtime')['game']
let embeddable: typeof import('../src/ui/studio/Tools')['embeddable']
beforeAll(async () => { ({ game } = await import('../src/ui/runtime')); ({ embeddable } = await import('../src/ui/studio/Tools')) })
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
  expect(solve).not.toHaveBeenCalled(); expect(production).not.toHaveBeenCalled()
  solve.mockRestore(); production.mockRestore()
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
