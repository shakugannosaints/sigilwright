import Decimal from 'break_eternity.js'
import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { createSubarraySample } from '../src/content/economy/subarray-samples'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { analyze } from '../src/core/sigil/analyze'
import type { TrialDef } from '../src/core/economy/types'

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

it('rejects an extra outer loop with insufficient contribution even though it improves echo', () => {
  const g = readyGame()
  const base = addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc,
    'circle', { cx: 0, cy: 0, r: .7 }).doc
  let arcs = addShape(base, 'arc', { x1: -.9, y1: 0, x2: .9, y2: 0, h: .9 }).doc
  arcs = addShape(arcs, 'arc', { x1: .9, y1: 0, x2: -.9, y2: 0, h: .9 }).doc
  const circle = addShape(base, 'circle', { cx: 0, cy: 0, r: .9 }).doc
  const ctx = g.trialCtx({ capacity: 80 } as TrialDef), options = { namedFilter: () => false }
  const before = analyze(base, ctx, options), after = analyze(arcs, ctx, options), equivalent = analyze(circle, ctx, options)
  const multiplier = (a: typeof after, rule: string) => a.cores[0].muls.find(m => m.rule === rule)!.mul
  // The outer boundary is new geometry, irrespective of its drawing tool.
  expect(after.features.circles).toHaveLength(before.features.circles.length + 1)
  expect(after.total).toBeCloseTo(equivalent.total, 12)
  expect(multiplier(after, 'st.stream')).toBe(multiplier(before, 'st.stream'))
  expect(multiplier(after, 'st.echo')).toBeGreaterThan(multiplier(before, 'st.echo'))
  const q = g.curveQuality(arcs)
  expect(q.contribution).toBeCloseTo(equivalent.total - before.total, 12)
  expect(q.contribution).toBeGreaterThan(0)
  expect(q.share).toBeCloseTo(q.contribution / after.total, 12)
  expect(q.contribution).toBeLessThan(g.stats.get('unity.designP'))
  expect(q.share).toBeLessThan(.2)
  expect(q.eligible).toBe(false)
  g.createDesign('旧闭合流线样机', arcs)
  expect(g.bestCurveP()).toBe(0)
  g.checkUnlocks()
  expect(g.state.flags['ability.subCurve']).toBeUndefined()
  expect(g.research('r.sub.curve')).toBe(false)
})

it('gives truly coincident arc fragments zero contribution and no application proof', () => {
  const g = readyGame()
  const base = addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc,
    'circle', { cx: 0, cy: 0, r: .7 }).doc
  let duplicate = addShape(base, 'arc', { x1: -.7, y1: 0, x2: .7, y2: 0, h: .7 }).doc
  duplicate = addShape(duplicate, 'arc', { x1: .7, y1: 0, x2: -.7, y2: 0, h: .7 }).doc
  const ctx = g.trialCtx({ capacity: 80 } as TrialDef), before = analyze(base, ctx), after = analyze(duplicate, ctx)
  expect(after.total).toBeCloseTo(before.total, 12)
  expect(after.features.circles).toHaveLength(before.features.circles.length)
  expect(g.curveQuality(duplicate)).toMatchObject({ contribution: 0, share: 0, eligible: false })
  g.createDesign('重合圆弧', duplicate)
  expect(g.bestCurveP()).toBe(0)
  g.checkUnlocks()
  expect(g.state.flags['ability.subCurve']).toBeUndefined()
  expect(g.research('r.sub.curve')).toBe(false)
})
