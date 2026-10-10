import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { applyReset } from '../src/core/economy/reset'
import { serialize, deserialize } from '../src/core/save/save'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

function handPolygon(n: number, scaleX = 1) {
  let doc = emptyDoc()
  const vertices = Array.from({ length: n }, (_, i) => ({ x: scaleX * .7 * Math.cos(i * 2 * Math.PI / n), y: .7 * Math.sin(i * 2 * Math.PI / n) }))
  for (let i = 0; i < n; i++) {
    const from = vertices[i], to = vertices[(i + 1) % n]
    doc = addShape(doc, 'segment', { x1: from.x, y1: from.y, x2: to.x, y2: to.y }).doc
  }
  return doc
}

describe('drawing discovery without progression bypass', () => {
  it.each([
    ['r.square', 'core.square', 4, 1],
    ['r.hex', 'core.hex', 6, 1],
    ['r.itri', 'core.itri', 3, 6],
  ] as const)('remembers a segment-built outline for %s without granting its production', (research, rule, sides, tier) => {
    const game = new Game(); game.state.research.push('r.segment'); game.invalidate()
    const doc = handPolygon(sides, research === 'r.itri' ? .5 : 1)
    const full = game.researchCost(research).insight
    const analysis = game.analyzeDoc(doc)
    expect(analysis.observations?.find(hit => hit.rule === rule)?.highlight.sort()).toEqual(doc.shapes.map(s => s.id).sort())
    expect(analysis.cores.some(core => core.core.rule === rule)).toBe(false)
    expect(analysis.total).toBe(0)
    game.notice(unpackPreview(structuredClone(packPreview(1, analysis))))
    expect(game.state.rules[rule]).toBe('aware')
    expect(game.researchDiscount(research)).toBe(.5)
    expect(game.researchCost(research).insight.eq(full.mul(.5))).toBe(true)
    expect(game.hasResearch(research)).toBe(false)
    const restored = new Game(deserialize(serialize(game.state)))
    expect(restored.researchDiscount(research)).toBe(.5)
    if (tier > 1) {
      restored.state.res.insight = new Decimal('1e300')
      expect(restored.research(research)).toBe(false)
      expect(restored.analyzeDoc(doc).cores.some(core => core.core.rule === rule)).toBe(false)
    }
  })

  it('rejects incomplete, scalene and guide-only triangles as Flame Edge evidence', () => {
    const game = new Game(); game.state.research.push('r.segment'); game.invalidate()
    const triangle = handPolygon(3, .5)
    const incomplete = { ...triangle, shapes: triangle.shapes.slice(0, 2) }
    const guides = { ...triangle, shapes: triangle.shapes.map(s => ({ ...s, guide: true })) }
    let scalene = emptyDoc()
    const points = [{ x: -.6, y: -.5 }, { x: .6, y: -.5 }, { x: -.2, y: .6 }]
    for (let i = 0; i < 3; i++) {
      const a = points[i], b = points[(i + 1) % 3]
      scalene = addShape(scalene, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
    }
    for (const doc of [incomplete, guides, scalene]) {
      const analysis = game.analyzeDoc(doc)
      expect(analysis.observations?.some(hit => hit.rule === 'core.itri')).toBe(false)
      game.notice(analysis)
      expect(game.researchDiscovered('r.itri')).toBe(false)
    }
  })

  it('rewards an older save with a mastered rule but no formal purchase', () => {
    const game = new Game(); game.state.ward = 3
    game.state.research.push('r.square', 'r.hex', 'r.segment')
    game.state.rules['core.pent'] = 'mastered'; game.invalidate()
    const doc = handPolygon(5)
    game.notice(game.analyzeDoc(doc))
    expect(game.researchDiscovered('r.pent')).toBe(true)
    expect(game.researchDiscount('r.pent')).toBe(.5)
    game.state.res.insight = game.researchCost('r.pent').insight
    const key = game.geometryContextKey()
    expect(game.research('r.pent')).toBe(true)
    expect(game.geometryContextKey()).not.toBe(key)
    expect(game.analyzeDoc(doc).observations?.some(hit => hit.rule === 'core.pent')).toBe(false)
  })
  it('remembers a pentagon, discounts its first research and leaves tier-locked production inactive', () => {
    const game = new Game(); game.state.research.push('r.square', 'r.hex', 'r.segment'); game.invalidate()
    const before = game.researchCost('r.pent').insight, doc = handPolygon(5)
    const analysis = game.analyzeDoc(doc)
    expect(analysis.observations?.some(hit => hit.rule === 'core.pent')).toBe(true)
    expect(analysis.output.aether).toBe(0)
    const notices: unknown[] = []; game.bus.on('research:discovered', event => notices.push(event))
    game.notice(analysis); game.notice(game.analyzeDoc(doc))
    expect(notices).toEqual([{ research: 'r.pent', rule: 'core.pent' }])
    expect(game.state.rules['core.pent']).toBe('aware')
    expect(game.researchDiscount('r.pent')).toBe(.5)
    expect(game.researchCost('r.pent').insight.eq(before.mul(.5))).toBe(true)
    game.state.res.insight = new Decimal('1e100')
    expect(game.researchVisible('r.pent')).toBe(false)
    expect(game.researchReady('r.pent')).toBe(false)
    expect(game.research('r.pent')).toBe(false)
    expect(game.isUnlocked('prim', 'pent')).toBe(false)
    expect(game.analyzeDoc(doc).output.aether).toBe(0)
    game.state.ward = 3; game.invalidate()
    expect(game.research('r.pent')).toBe(true)
    expect(game.researchDiscount('r.pent')).toBe(1)
    expect(game.isUnlocked('prim', 'pent')).toBe(true)
  })

  it('also rewards drawing after the stage opens and before buying; purchase consumes only the discount', () => {
    const game = new Game(); game.state.ward = 3; game.state.research.push('r.square', 'r.hex', 'r.segment'); game.invalidate()
    game.notice(game.analyzeDoc(handPolygon(5)))
    expect(game.researchDiscovered('r.pent')).toBe(true)
    const discounted = game.researchCost('r.pent').insight
    game.state.res.insight = discounted
    expect(game.research('r.pent')).toBe(true)
    expect(game.state.res.insight.eq(0)).toBe(true)
    expect(game.researchDiscovered('r.pent')).toBe(true)
    expect(game.researchDiscount('r.pent')).toBe(1)
  })

  it('preserves discovery across deletion, save reload and each reset layer', () => {
    const game = new Game(); game.state.research.push('r.square', 'r.hex', 'r.segment'); game.invalidate()
    const doc = handPolygon(5), id = game.createDesign('Exploration', doc)
    game.notice(game.analyzeDoc(doc)); game.deleteDesign(id)
    const restored = new Game(deserialize(serialize(game.state)))
    for (const layer of ['reforge', 'ascend', 'unity'] as const) {
      applyReset(restored.state, restored.stats, layer)
      expect(restored.researchDiscount('r.pent')).toBe(.5)
      expect(restored.researchReady('r.pent')).toBe(false)
    }
  })

  it('does not reward already purchased research, deepenings, or bypass missing prerequisites', () => {
    const game = new Game(); game.state.research.push('r.square'); game.state.researchHistory.push('r.square')
    game.state.researchDiscoveries = ['r.hex', 'r.d.pent']; game.invalidate()
    expect(game.researchDiscount('r.d.pent')).toBe(1)
    expect(game.researchDiscount('r.square')).toBe(1)
    expect(game.researchReady('r.segment')).toBe(false)
    const pent = R.research.must('r.pent')
    expect(Object.keys(game.researchCost(pent.id))).toEqual(Object.keys(pent.cost))
  })
})
