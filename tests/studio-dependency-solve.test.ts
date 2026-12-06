import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import graduation from './fixtures/planar-graduation.json'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { applyDependency, solveDependencies, unresolvedDependencies } from '../src/ui/studio/solveDependencies'
import { prepareDependencies } from '../src/ui/studio/dependencies.worker'

afterEach(() => vi.unstubAllGlobals())

it('solves the ten distinct Aether sub-sigils in a saved graduation generator from the inside out', () => {
  const game = new Game(deserialize(JSON.stringify(graduation.state)))
  const chain = Array.from({ length: 10 }, (_, i) => 'd' + (56 + i))
  const parent = game.state.designs.d66
  expect(parent.name).toBe('毕业·玄生成阵')
  const originalOutput = game.productionShape(parent.id)!.economy!.output.aether
  expect(originalOutput.gt(0)).toBe(true)
  for (const id of chain) game.state.designs[id].unresolved = true
  // Another paused drawing must not be released by a solve scoped to this parent.
  game.state.designs.d2.unresolved = true
  game.invalidate()
  expect(parent.unresolved).toBeFalsy()
  expect(game.designReady(parent.id)).toBe(false)
  expect(unresolvedDependencies(game, parent.doc, parent.id)).toEqual(chain)

  const workerGame = new Game(deserialize(serialize(game.state)))
  for (const result of prepareDependencies(workerGame, chain)) {
    expect(game.designReady(parent.id)).toBe(false)
    expect(applyDependency(game, result)).toBe(true)
  }
  expect(unresolvedDependencies(game, parent.doc, parent.id)).toEqual([])
  expect(game.designReady(parent.id)).toBe(true)
  expect(game.state.designs.d2.unresolved).toBe(true)
  const restored = new Game(deserialize(serialize(game.state)))
  expect(restored.designReady(parent.id)).toBe(true)
  const production = restored.productionShape(parent.id)!
  expect(production.kind).toBe('generator')
  expect(production.economy!.output.aether.eq(originalOutput)).toBe(true)
})

function simpleChain() {
  const g = new Game()
  const leaf = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
  const child = g.createDesign('child', leaf, undefined, true)
  const parent = addShape(leaf, 'sub', { cx: 0, cy: 0, r: .4, did: Number(child.slice(1)), rot: 0 }).doc
  return { g, child, parent }
}

it('rejects dependency results computed before an edit without clearing the edited drawing’s flag', () => {
  const { g, child } = simpleChain()
  const snapshot = new Game(deserialize(serialize(g.state)))
  const [result] = prepareDependencies(snapshot, [child])
  const changed = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .9 }).doc
  expect(g.saveDesign(child, changed, undefined, true)).toBe(true)
  expect(applyDependency(g, result)).toBe(false)
  expect(g.state.designs[child].unresolved).toBe(true)
})

it('cancels an outstanding worker without releasing the dependency', async () => {
  const terminate = vi.fn()
  vi.stubGlobal('Worker', class { terminate = terminate; postMessage() {} })
  const { g, parent, child } = simpleChain()
  const controller = new AbortController()
  const pending = solveDependencies(g, parent, undefined, controller.signal, () => {})
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(terminate).toHaveBeenCalledOnce()
  expect(g.state.designs[child].unresolved).toBe(true)
})
