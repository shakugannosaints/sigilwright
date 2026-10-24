import { expect, it } from 'vitest'
import '../src/content'
import { reuseProductionCaches } from '../src/content/testing/productionPresets'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

function setup() {
  const g = new Game()
  g.state.ward = 6; g.state.research = ['r.sub']; g.invalidate()
  const triangle = (r: number) => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: r, rot: 0 }).doc
  const leaf = g.createDesign('leaf', triangle(.4))
  const root = g.createDesign('root', addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .6, rot: 0, did: Number(leaf.slice(1)) }).doc)
  const shape = g.productionShape(root)
  expect(shape).toBeDefined()
  return { g, root, leaf, triangle, shape }
}

it('keeps exact production and geometry warm while preserving the receiving state', () => {
  const { g, root, shape } = setup(), target = new Game(deserialize(serialize(g.state)))
  const before = serialize(target.state)
  expect(target.peekProductionShape(root)).toBeUndefined()
  reuseProductionCaches(target, g)
  expect(target.peekProductionShape(root)).toBe(shape)
  expect(target.peekGeometryAnalysis(root)).toBeDefined()
  expect(target.productionShape(root)).toBe(shape)
  expect(serialize(target.state)).toBe(before)
})

it.each(['reference', 'unresolved', 'context'])('rejects stale production after %s changes', change => {
  const { g, root, leaf, triangle } = setup(), target = new Game(deserialize(serialize(g.state)))
  if (change === 'reference') {
    target.state.designs[leaf].doc = triangle(.7)
    // Equal revision keys still require the actual referenced body to match.
    expect(target.savedAnalysisKey(root)).toBe(g.savedAnalysisKey(root))
  } else if (change === 'unresolved') target.state.designs[leaf].unresolved = true
  else { target.state.research = []; target.invalidate() }
  const before = serialize(target.state)
  reuseProductionCaches(target, g)
  expect(target.peekProductionShape(root)).toBeUndefined()
  expect(target.peekGeometryAnalysis(root)).toBeUndefined()
  expect(serialize(target.state)).toBe(before)
})

it('carries geometry for completed production without adding unrelated library previews', () => {
  const { g, root } = setup()
  const unused = g.createDesign('unused', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .3 }).doc)
  g.analysisFor(unused)
  expect(g.peekGeometryAnalysis(unused)).toBeDefined()
  expect(g.peekProductionShape(unused)).toBeUndefined()
  const target = new Game(deserialize(serialize(g.state)))
  reuseProductionCaches(target, g)
  expect(target.peekGeometryAnalysis(root)).toBeDefined()
  expect(target.peekGeometryAnalysis(unused)).toBeUndefined()
})
