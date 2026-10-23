import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyzeLey, type LeyLine, type LeyPoint } from '../src/core/ley/ley'
import { arcGeometry, distance, LEY_ARC_LIMIT, LEY_RADIUS, makeArc, onStroke, physicalTracks, polar, strokeIntersections, tangentStroke, validStroke } from '../src/core/ley/geometry'
import { analyzeSpellcraft } from '../src/core/ley/spellcraft'
import { SPELLCRAFT_EXAMPLES } from '../src/content/ley/spellcraft-examples'
import { exportLeyLines, importLeyLines } from '../src/core/ley/share'
import { captureLey, cleanLeyPresets, restoreLey } from '../src/core/ley/presets'
import { deserialize, serialize } from '../src/core/save/save'
import { drawArc, drawSegment, moveEndpoint } from '../src/ui/ley/drawing'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

const game = () => {
  const g = new Game(); g.state.ward = 5
  g.state.research.push('r.ley', 'r.ley.tangent', 'r.ley.orbit', 'r.ley.junction'); g.invalidate()
  return g
}
const context = () => ({ ...game().leyCtx(), maxLines: 24, namedActive: () => true })
const run = (points: LeyPoint[], lines: LeyLine[], ctx = context()) => analyzeLey(points, lines, ctx, R.leyRules.all(), R.leyNamed.all())

describe('precise ley geometry', () => {
  it('preserves original straight constructions and lets their crossings benefit from research', () => {
    const g = game(), old = { ...g.leyCtx(), maxLines: 24, spellcraft: undefined, namedActive: () => true }
    const points = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, x: (i % 3 - 1) * .4, y: (Math.floor(i / 3) - 1) * .4, gen: true }))
    const lines = [[0, 2], [3, 5], [6, 8], [0, 6], [1, 7], [2, 8], [0, 8], [2, 6]].map(([a, b], i) => ({ id: `l${i}`, a: points[a], b: points[b] }))
    const before = run(points, lines, old), after = run(points, lines)
    expect(after.named).toEqual(before.named)
    expect(after.named).toContain('grid')
    expect(after.spellcraft.relations.some(r => r.type === 'junction')).toBe(true)
    for (const p of points) expect(after.mul[p.id]).toBeGreaterThanOrEqual(before.mul[p.id])
  })
  it('constructs analytic tangent feet and distinct left/right sides', () => {
    const [a, b] = SPELLCRAFT_EXAMPLES[0].points, left = tangentStroke('l', a, b, 1)!, right = tangentStroke('r', a, b, -1)!
    for (const l of [left, right]) {
      const u = { x: l.b.x - l.a.x, y: l.b.y - l.a.y }, length = Math.hypot(u.x, u.y)
      expect(Math.abs((b.x - l.a.x) * u.y - (b.y - l.a.y) * u.x) / length).toBeCloseTo(LEY_RADIUS, 12)
      expect(onStroke(l, a, 1e-9, LEY_RADIUS)).toBe(true)
    }
    const one = analyzeSpellcraft([a, b], [left], context().spellcraft)
    const both = analyzeSpellcraft([a, b], [left, right], context().spellcraft)
    expect(one.relations[0].type).toBe('tangent'); expect(both.relations.some(r => r.type === 'paired')).toBe(true)
    expect(both.bonus[a.id]).toBeGreaterThan(one.bonus[a.id] * 2)
  })
  it('recognizes only visible finite arcs and transverse intersections with continuation', () => {
    const c = makeArc('arc', { x: 0, y: 0 }, .5, -Math.PI / 3, Math.PI * 2 / 3)
    const horizontal: LeyLine = { id: 'h', kind: 'segment', a: { x: -.8, y: 0 }, b: { x: .8, y: 0 } }
    expect(strokeIntersections(c, horizontal)).toHaveLength(1)
    expect(strokeIntersections(c, horizontal)[0].x).toBeCloseTo(.5, 12)
    expect(onStroke(c, { x: -.5, y: 0 }, .003)).toBe(false)
    expect(validStroke({ ...c, bulge: 2 })).toBe(false)
    expect(validStroke(makeArc('outside', { x: .8, y: 0 }, .5, -Math.PI / 3, Math.PI * 2 / 3))).toBe(false)
  })
  it('joins arc seams and physical duplicates independently of input order', () => {
    const e = SPELLCRAFT_EXAMPLES[3], ctx = context().spellcraft
    const first = analyzeSpellcraft(e.points, e.strokes, ctx)
    const repeated = e.strokes.flatMap(l => [l, { ...l, id: l.id + '-copy' }])
    for (const strokes of [repeated, [...e.strokes].reverse()]) for (const p of e.points)
      expect(analyzeSpellcraft(e.points, strokes, ctx).bonus[p.id] ?? 0).toBeCloseTo(first.bonus[p.id] ?? 0, 12)
    const a = makeArc('a', { x: 0, y: 0 }, .5, -1, 2), split = [makeArc('b', { x: 0, y: 0 }, .5, -1, 1), makeArc('c', { x: 0, y: 0 }, .5, 0, 1)]
    const track = physicalTracks([a])[0], joined = physicalTracks(split)[0]
    expect(joined.lo).toBeCloseTo(track.lo, 12); expect(joined.hi).toBeCloseTo(track.hi, 12)
  })
  it('preserves rewards under rotations and reflections, including the angular seam', () => {
    for (const e of SPELLCRAFT_EXAMPLES) {
      const expected = analyzeSpellcraft(e.points, e.strokes, context().spellcraft)
      for (const angle of [.37, 2.1, 4.9]) for (const sign of [-1, 1]) {
        const transform = (p: { x: number; y: number }) => ({ x: p.x * Math.cos(angle) - sign * p.y * Math.sin(angle), y: p.x * Math.sin(angle) + sign * p.y * Math.cos(angle) })
        const points = e.points.map(p => ({ ...p, ...transform(p) }))
        const lines = e.strokes.map(l => ({ ...l, a: transform(l.a), b: transform(l.b), ...(l.kind === 'arc' ? { bulge: sign * l.bulge! } : {}) }))
        const actual = analyzeSpellcraft(points, lines, context().spellcraft)
        expect(actual.relations.map(r => r.type).sort()).toEqual(expected.relations.map(r => r.type).sort())
        for (const p of points) expect(actual.bonus[p.id] ?? 0).toBeCloseTo(expected.bonus[p.id] ?? 0, 9)
      }
    }
  })
  it('includes supported straight crossings in the same junction family', () => {
    const points = [{ id: 'o', x: 0, y: 0, gen: true }, { id: 'x', x: .4, y: 0, gen: false }, { id: 'y', x: 0, y: .4, gen: false }]
    const lines: LeyLine[] = [{ id: 'x', a: { x: -.8, y: 0 }, b: { x: .8, y: 0 } }, { id: 'y', a: { x: 0, y: -.8 }, b: { x: 0, y: .8 } }]
    const actual = run(points, lines), base = run(points, lines, { ...context(), spellcraft: undefined })
    expect(actual.spellcraft.relations.some(r => r.type === 'junction' && r.usedBy.includes('o'))).toBe(true)
    expect(actual.mul.o).toBeGreaterThan(base.mul.o)
  })
  it('uses paid gates, the drawing limit and additive attribution of the settled gain', () => {
    for (const e of SPELLCRAFT_EXAMPLES) {
      expect(e.strokes.every(l => validStroke(l))).toBe(true)
      const none = run(e.points, e.strokes, { ...context(), spellcraft: undefined })
      const full = run(e.points, e.strokes)
      expect(full.mean).toBeGreaterThanOrEqual(none.mean)
      expect(run(e.points, e.strokes, { ...context(), maxLines: 0 }).mean).toBe(1)
      for (const [id, bonus] of Object.entries(full.spellcraft.bonus)) {
        expect(bonus).toBeLessThanOrEqual(full.mul[id] - 1 + 1e-12)
        expect(Object.values(full.byFamily).reduce((sum, family) => sum + family[id], 0)).toBeCloseTo(full.mul[id] - 1, 12)
      }
    }
  })
  it('preserves geometry in shares, saved presets, resets and ordinary serialization', () => {
    const e = SPELLCRAFT_EXAMPLES[3], g = game(), layout = { pos: Object.fromEntries(e.points.map(p => [p.id, { x: p.x, y: p.y }])), lines: e.strokes }
    expect(exportLeyLines(e.strokes)).toMatch(/^SWL2\./)
    expect(importLeyLines(exportLeyLines(e.strokes)).map(({ id: _, ...l }) => l)).toEqual(e.strokes.map(({ id: _, ...l }) => l))
    const preset = { id: 'test', name: '弧轨', layout: captureLey(layout, e.points) }
    expect(restoreLey(cleanLeyPresets([preset])[0], e.points).layout).toEqual(layout)
    g.setLey(layout); g.state.leyPresets = [preset]
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.ley).toEqual(layout); expect(restored.state.leyPresets).toEqual([preset])
  })
  it('keeps compass centres fixed during endpoint adjustment and extends snapped through-strokes', () => {
    const a = { x: 0, y: 0 }, b = { x: .5, y: 0 }, line = drawSegment('s', a, b, [a, b])!
    expect(onStroke(line, a, 1e-9, LEY_RADIUS)).toBe(true); expect(onStroke(line, b, 1e-9, LEY_RADIUS)).toBe(true)
    const arc = drawArc('a', a, b, polar(a, .5, 1), [b])!
    const moved = moveEndpoint(arc, 'b', { x: 0, y: .7 }), geometry = arcGeometry(moved)!
    expect(distance(geometry.center, a)).toBeLessThan(1e-10)
    expect(geometry.radius).toBeCloseTo(.5, 12)
    expect(Math.abs(geometry.sweep)).toBeLessThanOrEqual(LEY_ARC_LIMIT)
  })
  it.each(SPELLCRAFT_EXAMPLES)('keeps $id rewards and selected relations identical across array roles', e => {
    const generators = run(e.points, e.strokes)
    for (const allAmplifiers of [false, true]) {
      const points = e.points.map((p, i) => ({ ...p, gen: !allAmplifiers && i === 0 }))
      const old = run(points, e.strokes, { ...context(), spellcraft: undefined }), next = run(points, e.strokes)
      expect(next.mul).toEqual(generators.mul)
      expect(next.spellcraft).toEqual(generators.spellcraft)
      for (const [id, bonus] of Object.entries(next.spellcraft.bonus)) {
        expect(bonus).toBeGreaterThan(0)
        expect(next.mul[id]).toBeGreaterThan(old.mul[id])
        expect(next.spellcraft.relations.some(r => r.usedBy.includes(id))).toBe(true)
      }
      expect(next.mean).toBeCloseTo(allAmplifiers ? 1 : next.mul[points[0].id], 12)
    }
  })
  it('applies the full point multiplier to amplifiers after purchasing the ley lens', () => {
    const g = game(), e = SPELLCRAFT_EXAMPLES[3]
    g.state.research.push('r.amplifier', 'r.ley2')
    g.state.upgrades['u.slots'] = 10; g.state.upgrades['rw.lines'] = 3; g.invalidate()
    const generator = g.createDesign('generator', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
    const amplifier = g.createDesign('amplifier', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .4 }).doc)
    const nodes = e.points.map((p, i) => ({ id: p.id, type: 'sigil', design: i === 0 ? generator : amplifier, x: 0, y: 0 }))
    g.setBlueprint({ nodes, links: [] })
    g.setLey({ pos: Object.fromEntries(e.points.map(p => [p.id, { x: p.x, y: p.y }])), lines: e.strokes })
    const base = g.productionShape(amplifier)!
    expect(base.kind).toBe('amplifier')
    const layout = g.ley()
    const old = analyzeLey(g.leyPoints(), e.strokes, { ...g.leyCtx(), spellcraft: undefined }, R.leyRules.all(), R.leyNamed.all())
    for (const n of nodes.slice(1)) {
      expect(layout.spellcraft.bonus[n.id]).toBeGreaterThan(0)
      expect(layout.mul[n.id]).toBeGreaterThan(old.mul[n.id])
      expect(g.nodeEnv(n).analysis!.m).toBe(base.m)
    }
    g.state.res.seal = g.upgradeCost('rw.lens')
    expect(g.buyUpgradeN('rw.lens', 1)).toBe(1)
    expect(g.state.res.seal.eq(0)).toBe(true)
    expect(g.ley().mul).toEqual(layout.mul)
    expect(g.nodeEnv(nodes[0]).ley).toBe(layout.mul[nodes[0].id])
    const restored = new Game(deserialize(serialize(g.state)))
    for (const n of nodes.slice(1)) {
      expect(g.nodeEnv(n).analysis!.m).toBeCloseTo(base.m * layout.mul[n.id], 12)
      expect(g.nodeEnv(n).analysis!.T).toBe(base.T)
      expect(restored.nodeEnv(n).analysis!.m).toBeCloseTo(g.nodeEnv(n).analysis!.m, 12)
    }
  })
  it('pays for studies, stars and rewrites through the real purchase paths', () => {
    const g = new Game(); g.state.ward = 5; g.state.research.push('r.ley'); g.invalidate()
    const e = SPELLCRAFT_EXAMPLES[3]
    g.state.upgrades['u.slots'] = 10; g.invalidate()
    const design = g.createDesign('test', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
    g.setBlueprint({ nodes: e.points.map(p => ({ id: p.id, type: 'sigil', design, x: 0, y: 0 })), links: [] })
    g.setLey({ pos: Object.fromEntries(e.points.map(p => [p.id, { x: p.x, y: p.y }])), lines: e.strokes })
    let cached = g.ley()
    expect(analyzeSpellcraft(e.points, e.strokes, g.leyCtx().spellcraft).relations).toHaveLength(0)
    for (const id of ['r.ley.tangent', 'r.ley.orbit', 'r.ley.junction', 'r.d.ley.spellcraft']) {
      const cost = g.researchCost(id)
      for (const [currency, amount] of Object.entries(cost)) g.state.res[currency] = amount
      expect(g.researchN(id, 1), id).toBe(1)
      for (const currency of Object.keys(cost)) expect(g.state.res[currency].eq(0), currency).toBe(true)
      expect(g.ley(), id).not.toBe(cached)
      expect(g.ley()).toEqual(new Game(deserialize(serialize(g.state))).ley())
      cached = g.ley()
    }
    const light = (id: string) => {
      if (g.state.stars.includes(id)) return
      for (const parent of R.stars.must(id).requires) light(parent)
      g.state.res[g.starCurrency(id)] = g.starCost(id)
      expect(g.lightStar(id), id).toBe(true)
    }
    for (const family of ['tangent', 'orbit', 'junction']) light(`s5.spellcraft.${family}`)
    g.state.res.seal = g.upgradeCost('rw.spellcraft')
    expect(g.buyUpgradeN('rw.spellcraft', 1)).toBe(1)
    expect(g.state.res.seal.eq(0)).toBe(true)
    expect(g.ley()).not.toBe(cached)
    expect(g.ley()).toEqual(new Game(deserialize(serialize(g.state))).ley())
    expect(g.leyCtx().spellcraft!.strength).toBeCloseTo(1.09)
    expect(g.leyCtx().spellcraft!.familyStrength).toEqual({ tangent: 1.15, orbit: 1.15, junction: 1.25 })
  })
})
