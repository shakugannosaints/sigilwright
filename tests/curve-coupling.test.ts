import Decimal from 'break_eternity.js'
import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { createSubarraySample } from '../src/content/economy/subarray-samples'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

function readyGame() {
  const g = new Game()
  g.state.ward = 4
  g.state.research.push('r.sub', ...R.research.must('r.sub.curve').requires)
  g.invalidate()
  for (const [id, cost] of Object.entries(g.researchCost('r.sub.curve'))) g.state.res[id] = new Decimal(cost)
  return g
}

it('allows curve coupling after saving the real workbench curve sample and pays exactly once', () => {
  const g = readyGame()
  g.checkUnlocks()
  expect(g.researchReady('r.sub.curve')).toBe(false)
  expect(g.research('r.sub.curve')).toBe(false)
  const [id] = createSubarraySample(g, 'curve')
  const q = g.curveQuality(g.state.designs[id].doc)
  expect(q.eligible).toBe(true)
  expect(q.contribution).toBeGreaterThanOrEqual(g.stats.get('unity.designP'))
  expect(g.bestCurveP()).toBe(q.contribution)
  g.checkUnlocks()
  expect(g.state.flags['ability.subCurve']).toBe(1)
  expect(g.researchReady('r.sub.curve')).toBe(true)
  const cost = g.researchCost('r.sub.curve')
  expect(g.research('r.sub.curve')).toBe(true)
  for (const id of Object.keys(cost)) expect(g.state.res[id].eq(0)).toBe(true)
  expect(g.research('r.sub.curve')).toBe(false)
  expect(g.state.research.filter(id => id === 'r.sub.curve')).toHaveLength(1)
  // Curve practice alone reveals the later study; the final curve is still needed.
  expect(g.researchVisible('r.coating.entry')).toBe(true)
  expect(g.researchReady('r.coating.entry')).toBe(false)
  g.state.research.push('r.spiral');g.invalidate()
  for(const [id,cost]of Object.entries(g.researchCost('r.coating.entry')))g.state.res[id]=new Decimal(cost)
  expect(g.research('r.coating.entry')).toBe(true)
  expect(g.isUnlocked('tool','paint')).toBe(true)
  expect(g.researchLimit('r.coating.refine.coreRegion')).toBe(2)
})

it('requires actual curve contribution, not redundant arcs around an existing circular loop', () => {
  const g = readyGame()
  let redundant = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc
  redundant = addShape(redundant, 'circle', { cx: 0, cy: 0, r: .7 }).doc
  redundant = addShape(redundant, 'arc', { x1: -.9, y1: 0, x2: .9, y2: 0, h: .9 }).doc
  redundant = addShape(redundant, 'arc', { x1: .9, y1: 0, x2: -.9, y2: 0, h: .9 }).doc
  g.createDesign('旧闭合流线样机', redundant)
  expect(g.curveQuality(redundant).contribution).toBe(0)
  g.checkUnlocks()
  expect(g.state.flags['ability.subCurve']).toBeUndefined()
  expect(g.research('r.sub.curve')).toBe(false)
})
