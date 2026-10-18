import { expect, it } from 'vitest'
import '../src/content'
import { finishSteps, sliceSteps } from '../src/core/steps'
import { analyze, analyzeSteps, defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures } from '../src/core/sigil/features'
import { closedRegularPolygons, closedRegularPolygonsUncached, closedRegularPolygonSteps } from '../src/core/geometry/polygons'
import { Game } from '../src/core/economy/game'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { stressDrawing } from './fixtures/pipeline-stress-cases'
import { polygonIdentity } from './fixtures/proven-interstices'

const numeric = (value: unknown) => JSON.parse(JSON.stringify(value, (key, value) => key === 'ctx' ? undefined : value))

it('matches synchronous analysis after many exact geometry checkpoints', () => {
  const doc = stressDrawing('segments', 120), ctx = defaultContext({ precision: .01, wardTier: 6 })
  const steps = analyzeSteps(doc, ctx)
  let next = steps.next(), count = 0
  while (!next.done) { count++; next = steps.next() }
  expect(count).toBeGreaterThan(20)
  expect(numeric(next.value)).toEqual(numeric(analyze(doc, ctx)))
})

it('does not publish a partially searched polygon cache after cancellation', () => {
  const f = buildFeatures(stressDrawing('segments', 48), defaultContext({ precision: 0 }))
  const input = { active: f.active, tol: f.tol, precision: 0 }
  const abandoned = closedRegularPolygonSteps(input, [6, 4, 3])
  expect(abandoned.next().done).toBe(false)
  abandoned.return([])
  const completed = closedRegularPolygons(input, [6, 4, 3])
  const cold = closedRegularPolygonsUncached(input, [6, 4, 3])
  expect(cold.length).toBeGreaterThan(0)
  expect(polygonIdentity(completed)).toEqual(polygonIdentity(cold))
})

it('closes a cancelled task before its next computation slice', async () => {
  let current = true, closed = false, work = 0
  function* task(): Generator<void, number> {
    try { while (true) { work++; yield } }
    finally { closed = true }
  }
  const pending = sliceSteps(task(), () => current)
  setTimeout(() => { current = false }, 0)
  expect(await pending).toBeUndefined()
  const stopped = work
  expect(closed).toBe(true)
  await new Promise(resolve => setTimeout(resolve, 5))
  expect(work).toBe(stopped)
  expect(await sliceSteps((function* () { yield; return 7 })(), () => true)).toEqual({ value: 7 })
})

it('keeps cooperative economic preparation equal to a cold solve without certifying the draft', () => {
  const g = new Game(); g.state.ward = 6; g.invalidate()
  const doc = stressDrawing('segments', 64), id = g.createDesign('pending', doc, undefined, true)
  const request = { seq: 1, snapshot: analysisSnapshot(g), doc, id, inspect: true }
  expect(finishSteps(new EconomicPreviewEngine().evaluateSteps(request))).toEqual(new EconomicPreviewEngine().evaluate(request))
  expect(g.state.designs[id].unresolved).toBe(true)
})
