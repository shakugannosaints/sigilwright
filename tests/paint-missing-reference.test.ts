import { expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import graduation from './fixtures/planar-graduation.json'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { measurePaint } from '../src/core/paint/geometry'
import { paintScene } from '../src/core/paint/scene'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { designRate, productionAnalysis } from '../src/ui/studio/metrics'

function setup(painted = false) {
  const g = new Game(deserialize(JSON.stringify(graduation.state)))
  g.state.research.push('r.coating.entry')
  delete g.state.designs.d2
  if (painted) g.state.designs.d9.doc.shapes[0].paint = [{ from: 0, to: 1, color: 'fire', strength: 1 }]
  g.invalidate()
  return g
}

it.each([false, true])('preserves Yantra local production with an unresolved child, painted=%s', painted => {
  const g = setup(painted), doc = g.state.designs.d9.doc
  const geometry = g.analysisFor('d9')!
  // The missing bindu still leaves nine local cores. Only 25 of the 177
  // multi-outline points have three independent strokes.
  expect(geometry.load).toBeCloseTo(43.994, 3)
  expect(geometry.junctions).toBe(25)
  expect(geometry.total).toBeCloseTo(6313.777591, 4)
  expect(geometry.cores).toHaveLength(9)
  const plain = new Game(deserialize(serialize(g.state)))
  plain.state.research = plain.state.research.filter(id => !id.startsWith('r.coating.'))
  plain.invalidate()
  const expected = plain.economicForDesign('d9')!, draft = g.economicForDoc(doc)!, saved = g.economicForDesign('d9')!
  expect(expected.total.gt(0)).toBe(true)
  for (const actual of [draft, saved]) {
    expect(actual.paint?.complete).toBe(true)
    expect(actual.total.gte(expected.total)).toBe(true)
    if (!painted) expect(actual.total.eq(expected.total)).toBe(true)
  }
  const reply = new EconomicPreviewEngine().evaluate({ seq: 1, snapshot: serialize(g.state), doc, id: 'd9', inspect: true })
  expect(reply.economy?.paint?.complete).toBe(true)
  expect(new Decimal(reply.economy!.total).eq(saved.total)).toBe(true)
  expect(designRate(productionAnalysis(geometry, reply), g).gt(0)).toBe(true)
  expect(reply.inspection?.nodes[0].references.effective).toBe(0)
})

it('keeps painted reference interfaces and valid siblings when a descendant is missing', () => {
  const g = setup(true), child = g.state.designs.d9.doc
  let root = addShape(child, 'sub', { did: 9, cx: 0, cy: 0, r: .4, rot: 0 }).doc
  root = { ...root, shapes: root.shapes.map(s => s.prim === 'sub' && s.p.did === 2
    ? { ...s, paint: [{ from: 0, to: 1, color: 'fire' as const, strength: 1 }] } : s) }
  const lookup = (did: number) => g.state.designs[`d${did}`]?.doc
  const measured = measurePaint(root, lookup, 10)
  const local = measurePaint({ ...root, shapes: root.shapes.filter(s => s.prim !== 'sub' || s.p.did !== 9) })
  expect(measured.complete).toBe(true)
  expect(measured.used).toBeCloseTo(local.used + measurePaint(child).used * .4)
  const scene = paintScene(root, g.ctx().paint!, lookup)
  expect(scene.complete).toBe(true)
  const missingId = root.shapes.find(s => s.prim === 'sub' && s.p.did === 2)!.id
  expect(scene.layers.get('')?.strokes.some(s => s.ids.includes(missingId))).toBe(true)
  expect(scene.layers.has(root.shapes.at(-1)!.id + '/')).toBe(true)
  expect(g.economicForDoc(root)!.total.gt(0)).toBe(true)
})
