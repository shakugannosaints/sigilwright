import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'
import { serialize } from '../src/core/save/save'

function recipe() {
  let d = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.7, rot: Math.PI / 2 }).doc
  d = addShape(d, 'circle', { cx: 0, cy: 0, r: 0.7 }).doc
  d = addShape(d, 'arc', { x1: -0.9, y1: 0, x2: 0.9, y2: 0, h: 0.9 }).doc
  return addShape(d, 'arc', { x1: 0.9, y1: 0, x2: -0.9, y2: 0, h: 0.9 }).doc
}

describe('sidebar curve benchmark matches unity', () => {
  it('reports the verified recipe and matches the saved-design gate', () => {
    const state = newState(); state.ward = 4; state.research.push('r.arc')
    const g = new Game(state), d = recipe(), q = g.curveQuality(d)
    expect(q.contribution).toBeCloseTo(2.568384)
    expect(q.share).toBeCloseTo(0.6275862069)
    expect(q.eligible).toBe(true)
    g.createDesign('流线三角', d)
    expect(g.bestCurveP()).toBe(q.contribution)
  })
  it('does not qualify decorative curves without a curve structure rule', () => {
    const g = new Game(newState()), d = recipe()
    const broken = { ...d, shapes: d.shapes.filter(s => s.seq !== 4) }
    expect(g.curveQuality(broken).eligible).toBe(false)
    expect(g.curveQuality(emptyDoc()).contribution).toBe(0)
  })
  it('keeps the benchmark independent of workshop strengthening', () => {
    const a = new Game(newState()), state = newState()
    state.research.push('r.d.stream'); state.researchLv['r.d.stream'] = 8
    state.stars.push('s4.arc'); state.upgrades['u.ink'] = 30
    const b = new Game(state)
    expect(b.curveQuality(recipe())).toEqual(a.curveQuality(recipe()))
  })
  it('preserves curve metrics in the worker preview transfer', () => {
    const state = newState(); state.ward = 4; state.research.push('r.arc')
    const doc = recipe(), engine = new PreviewEngine()
    const reply = engine.compute({ id: 1, snapshot: serialize(state), doc, namedFound: [] })
    const transferred = structuredClone(reply)
    expect(unpackPreview(transferred).curveQuality).toEqual(new Game(state).curveQuality(doc))
  })
})
