import { expect, it } from 'vitest'
import '../src/content'
import { ruleChanges } from '../src/ui/studio/ruleChanges'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type AnalysisLine } from '../src/core/sigil/types'
const one = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
const two = addShape(one, 'circle', { cx: 0, cy: 0, r: .15 }).doc
const tri = one.shapes[0].id, circle = two.shapes[1].id
const line = (highlight: string[], count = 1): AnalysisLine => ({ rule: 'st.incircle', phase: 'structure', state: 'mastered',
  active: true, mul: 2.3, count, highlight, points: [], hits: [{ highlight, mul: 2.3 }] })
it('highlights the entire new relation, including its pre-existing participant', () => {
  const [change] = ruleChanges([], [line([tri, circle])], one, two)
  expect(change.current).toEqual([tri, circle])
  expect(change.old).toEqual([])
})
it('retains deleted evidence from the saved drawing', () => {
  const [change] = ruleChanges([line([tri, circle])], [], two, one)
  expect(change.current).toEqual([])
  expect(change.old.map(s => s.id)).toEqual([tri, circle])
})
it('compares individual hits instead of highlighting every unchanged hit', () => {
  const a = line([tri]), b = { ...line([tri, circle], 2), hits: [{ highlight: [tri], mul: 2.3 }, { highlight: [circle], mul: 2.3 }] }
  expect(ruleChanges([a], [b], one, two)[0].current).toEqual([circle])
})
it('detects moved evidence even with identical counts and multipliers', () => {
  const moved = { ...one, shapes: one.shapes.map(s => ({ ...s, p: { ...s.p, cx: .2 } })) }
  const [change] = ruleChanges([line([tri])], [line([tri])], one, moved)
  expect(change.current).toEqual([tri])
  expect(change.old[0].p.cx).toBe(0)
})
it('compares actual contact points even when the rewarded count is capped', () => {
  const a = { ...line([tri]), rule: 'gl.junction', phase: 'global' as const, hits: undefined, count: 10, value: 12,
    points: [{ x: 0, y: 0 }, { x: .2, y: 0 }] }
  const b = { ...a, value: 11, points: [{ x: 0, y: 0 }] }
  const [change] = ruleChanges([a], [b], one, one)
  expect(change.oldPoints).toEqual([{ x: .2, y: 0 }])
  expect(change.points).toEqual([])
})
it('ignores evidence order and inactive rules without mutating inputs', () => {
  const a = line([tri, circle]), b = line([circle, tri])
  expect(ruleChanges([a], [b], two, two)).toEqual([])
  expect(ruleChanges([{ ...a, active: false }], [], two, two)).toEqual([])
  expect(a.highlight).toEqual([tri, circle])
})
it('accepts older cached results without per-hit metadata', () => {
  expect(ruleChanges([{ ...line([tri]), hits: undefined }], [line([tri])], one, one)).toEqual([])
})
it('shares identical evidence across hits while preserving tiny parameter changes and external IDs', () => {
  const a = { ...line([tri, circle]), hits: [
    { highlight: [tri, 'ward', circle], mul: 1.2 }, { highlight: [tri, circle], mul: 1.3 },
  ] }
  const b = { ...a, hits: [
    { highlight: [circle, 'ward', tri], mul: 1.2 }, { highlight: [circle, tri], mul: 1.3 },
  ] }
  const same = { ...two, shapes: two.shapes.map(s => ({ ...s, p: Object.fromEntries(Object.entries(s.p).reverse()) })) }
  expect(ruleChanges([a], [b], two, same)).toEqual([])
  same.shapes[0].p.rot = 1e-14
  const [change] = ruleChanges([a], [b], two, same)
  expect(change.current).toEqual([circle, 'ward', tri])
  expect(change.old).toEqual(two.shapes)
})
