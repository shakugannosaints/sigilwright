import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { R } from '../src/core/registry'
import { corePolygonFacts, polygonFacts } from '../src/core/geometry/facts'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params, type RuleState, type SigilDoc } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'
import { inConvexPolygon } from '../src/core/math/vec'
import { PHI } from '../src/content/primitives/curves'
import { BAL } from '../src/content/economy/balance'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .02, symCap: 30 })
const tri = (d: SigilDoc, R_ = .6, rot = 0) => addShape(d, 'tri', { cx: 0, cy: 0, R: R_, rot }).doc
function outline(d: SigilDoc, prim: string, p: Params) {
  for (const c of R.primitives.must(prim).geom(p).curves) {
    if (c.t !== 'seg') throw new Error('expected polygon edge')
    d = addShape(d, 'segment', { x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y }).doc
  }
  return d
}
function outlineTriangles(d: SigilDoc) {
  return d.shapes.reduce((result, s) => s.prim === 'tri' ? outline(result, s.prim, s.p) : addShape(result, s.prim, s.p).doc, emptyDoc())
}

describe('relations belong to core geometry rather than provenance', () => {
  it.each(['unknown', 'aware'] as RuleState[])('does not turn an outlined triangle into a core before interstice mastery (%s)', state => {
    let d = outline(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 })
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    const a = analyze(d, { ...ctx, ruleState: id => id === 'core.interstice' ? state : 'mastered' })
    expect(a.cores).toEqual([])
    expect(a.kind).toBe('amplifier')
    expect(a.output.fire).toBe(0)
    expect(a.lines.find(l => l.rule === 'core.interstice')?.active).toBe(false)
    expect(a.lines.some(l => l.rule === 'st.incircle' || l.rule === 'st.chain')).toBe(false)
  })

  it.each([['tri', 3, 'core.tri'], ['square', 4, 'core.square'], ['hex', 6, 'core.hex']] as const)(
    'creates an outlined %s only through mastered interstice and its mastered base core rule', (prim, sides, baseRule) => {
      const d = outline(emptyDoc(), prim, { cx: 0, cy: 0, R: .6, rot: 0 })
      for (const locked of [{ ...ctx, wardTier: 1 }, { ...ctx, ruleState: (id: string): RuleState => id === baseRule ? 'unknown' : 'mastered' }])
        expect(analyze(d, locked).cores).toEqual([])
      const a = analyze(d, ctx)
      expect(a.cores).toHaveLength(1)
      expect(a.cores[0].core).toMatchObject({ rule: 'core.interstice', kind: 'derived', sides })
      expect(a.cores[0].core.sourceShapeId).toBeUndefined()
    },
  )

  it.each([
    ['pent', { cx: 0, cy: 0, R: .6, rot: 0 }],
    ['itri', { ax: 0, ay: .4, rot: -Math.PI / 2, h: .6, w: .2 }],
  ] as [string, Params][])('does not create a core for an unsupported closed %s outline, even with interstice mastered', (prim, p) => {
    const a = analyze(outline(emptyDoc(), prim, p), ctx)
    expect(a.cores).toEqual([])
    expect(a.kind).toBe('amplifier')
    expect(a.lines.some(l => l.rule === 'st.incircle' || l.rule === 'st.width' || l.rule === 'st.pentad')).toBe(false)
  })

  it('gives the central interstice its enclosing hexagram, without rewarding the outer triangles', () => {
    const a = analyze(tri(tri(emptyDoc()), .6, Math.PI), ctx)
    const center = a.cores.find(c => c.core.kind === 'derived' && c.core.sides === 6)!
    expect(center.muls.find(m => m.rule === 'st.starglow')?.mul).toBeCloseTo(1.6)
    expect(a.cores.filter(c => c.core.kind === 'polygon').every(c => !c.muls.some(m => m.rule === 'st.starglow'))).toBe(true)
    expect(a.cores.filter(c => c.core.kind === 'derived' && c.core.sides === 3).every(c => !c.muls.some(m => m.rule === 'st.starglow'))).toBe(true)
  })

  it.each([.03, .02])('awards every enclosed core in the player package at precision %s', precision => {
    const share = readFileSync(new URL('./fixtures/starglow-player-code.txt', import.meta.url), 'utf8')
    const d = importDesignPackage(share).designs[0].doc
    const a = analyze(d, { ...ctx, precision }), f = a.features
    const triangles = f.active.filter(s => polygonFacts(s.geom, f.tol)?.regular?.n === 3)
    // Independent oracle: no shared-source filter and no production star detector.
    const regions: typeof triangles[] = []
    for (let i = 0; i < triangles.length; i++) for (let j = i + 1; j < triangles.length; j++) {
      const x = triangles[i], y = triangles[j], c = polygonFacts(x.geom, f.tol)!.centroid
      if (x.geom.vertices.every(v => y.geom.vertices.some(w => Math.hypot(v.x + w.x - 2 * c.x, v.y + w.y - 2 * c.y) <= f.tol))) regions.push([x, y])
    }
    const expected = a.cores.filter(c => regions.some(pair => c.core.vertices.every(v => pair.every(s => inConvexPolygon(v, s.geom.vertices, f.tol)))))
    expect(expected.length).toBeGreaterThan(300)
    expect(a.cores.filter(c => c.muls.some(m => m.rule === 'st.starglow')).map(c => c.core.id)).toEqual(expected.map(c => c.core.id))
    expect(f.byId.get('s55')?.reason).toBe('precision')
  })

  it('recognizes an incircle for a closed outline, while open spokes have no polygon sides', () => {
    let d = outline(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 })
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    const a = analyze(d, ctx), core = a.cores.find(c => c.core.kind === 'derived')!
    expect(core.muls.some(m => m.rule === 'st.incircle')).toBe(true)
    let open = emptyDoc()
    for (const tip of R.primitives.must('tri').geom({ cx: 0, cy: 0, R: .6, rot: 0 }).vertices)
      open = addShape(open, 'segment', { x1: 0, y1: 0, x2: tip.x, y2: tip.y }).doc
    open = addShape(open, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    const spokes = analyze(open, ctx).cores.filter(c => c.core.kind === 'spokes')
    expect(spokes).toHaveLength(1)
    expect(corePolygonFacts(spokes[0].core, ctx.precision)).toBeUndefined()
    expect(spokes[0].muls.some(m => m.rule === 'st.incircle' || m.rule === 'st.chain')).toBe(false)
  })

  it('links the actual inner and outer polygon boundaries through their common circle', () => {
    let d = outline(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 })
    d = tri(d, .3, Math.PI)
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    const a = analyze(d, ctx)
    const outer = a.cores.find(c => c.core.kind === 'derived' && Math.abs(c.core.circumR - .6) < 1e-8)!
    const inner = a.cores.find(c => c.core.sourceShapeId === 's4')!
    for (const core of [outer, inner]) expect(core.muls.find(m => m.rule === 'st.chain')?.mul).toBe(BAL.rules.chain.base)
  })

  it.each([['st.circum', .6], ['st.echo', .8], ['st.chamber', .7]] as const)(
    'preserves %s when an identical triangle is outlined with separate segments', (rule, r) => {
      const d = addShape(tri(emptyDoc()), 'circle', { cx: 0, cy: 0, r }).doc
      const direct = analyze(d, ctx).cores.find(c => c.core.sourceShapeId === 's1')!
      const derived = analyze(outlineTriangles(d), ctx).cores.find(c => c.core.kind === 'derived')!
      const hit = direct.muls.find(m => m.rule === rule)
      expect(hit).toBeDefined()
      expect(derived.muls.find(m => m.rule === rule)).toEqual(hit)
    },
  )

  it('keeps star enclosure and named hexagram detection independent of tool metadata', () => {
    const f = analyze(R.named.must('named.hexagram').sample!(), ctx).features
    const stars = R.rules.must('st.starglow').evaluate(f, ctx)
    const named = R.named.must('named.hexagram').detect(f)
    expect(stars.length).toBeGreaterThan(0)
    expect(named).not.toBeNull()
    const saved = f.active.map(s => [s.geom, s.geom.center, s.geom.radius, s.geom.sides] as const)
    try {
      for (const s of f.active.filter(s => polygonFacts(s.geom, f.tol)?.regular?.n === 3)) {
        s.geom.center = { x: 99, y: -99 }; s.geom.radius = 99; s.geom.sides = 99
      }
      expect(R.rules.must('st.starglow').evaluate(f, ctx)).toEqual(stars)
      expect(R.named.must('named.hexagram').detect(f)).toEqual(named)
    } finally {
      for (const [g, center, radius, sides] of saved) { g.center = center; g.radius = radius; g.sides = sides }
    }
  })

  it('preserves corrected geometry and core ownership in the editor worker transport', () => {
    const share = readFileSync(new URL('./fixtures/starglow-player-code.txt', import.meta.url), 'utf8')
    const a = analyze(importDesignPackage(share).designs[0].doc, ctx)
    const preview = unpackPreview(structuredClone(packPreview(1, a)))
    expect(preview.cores).toEqual(a.cores)
    for (const rule of ['st.starglow', 'st.incircle', 'st.chain', 'st.concur', 'st.coaxis'])
      expect(R.rules.must(rule).evaluate(preview.features, ctx)).toEqual(R.rules.must(rule).evaluate(a.features, ctx))
  })

  it('gives outlined and drawn Reuleaux triangles the same width relation and named recognition', () => {
    const sample = R.named.must('named.reuleaux').sample!()
    const direct = analyze(sample, ctx), derived = analyze(outlineTriangles(sample), ctx)
    const width = (a: typeof direct) => a.cores.filter(c => c.muls.some(m => m.rule === 'st.width'))
    expect(width(direct)).toHaveLength(1)
    expect(width(derived)).toHaveLength(1)
    expect(width(derived)[0].muls.find(m => m.rule === 'st.width')).toEqual(width(direct)[0].muls.find(m => m.rule === 'st.width'))
    expect(derived.named.some(n => n.id === 'named.reuleaux')).toBe(true)
  })

  it('locks the vertices of an outlined polygon at actual cycloid cusps', () => {
    const d = addShape(tri(emptyDoc()), 'cycloid', { cx: 0, cy: 0, R: .6, rot: 0, n: 3 }).doc
    const a = analyze(outlineTriangles(d), ctx), k = a.cores.find(c => c.core.kind === 'derived')!
    expect(k.muls.find(m => m.rule === 'st.lock')?.mul).toBeCloseTo(1 + 3 * BAL.rules.lock.base)
  })

  it('finds the same golden chain when its triangles are enclosed by separate segments', () => {
    let d = addShape(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: .8, rot: 0, q: 8, w: 1 }).doc
    for (let j = 0; j < 5; j++) {
      const angle = 4 * Math.PI - j * Math.PI / 2, rho = .8 * PHI ** -j
      d = addShape(d, 'tri', { cx: rho * Math.cos(angle), cy: rho * Math.sin(angle), R: .1 * PHI ** -j, rot: Math.PI / 2 }).doc
    }
    const a = analyze(outlineTriangles(d), { ...ctx, precision: .01 })
    expect(a.lines.find(l => l.rule === 'st.growth')?.count).toBe(5)
    expect(a.named.some(n => n.id === 'named.sequence')).toBe(true)
  })

  it('does not give interstices the concurrence reward earned by their source triangles', () => {
    let d = emptyDoc()
    d = tri(d, .8, 0)
    d = tri(d, .8, Math.PI)
    d = tri(d, .8 / Math.sqrt(3), Math.PI / 6)
    const a = analyze(d, ctx)
    expect(a.cores.filter(c => c.core.kind === 'polygon' && c.muls.some(m => m.rule === 'st.concur'))).toHaveLength(3)
    expect(a.cores.some(c => c.core.kind === 'derived')).toBe(true)
    expect(a.cores.filter(c => c.core.kind === 'derived').every(c => !c.muls.some(m => m.rule === 'st.concur' || m.rule === 'st.coaxis'))).toBe(true)
  })

  it('keeps distinct rotated interstices with the same center and radius', () => {
    let d = emptyDoc()
    for (const rot of [0, Math.PI, Math.PI / 6, 7 * Math.PI / 6]) d = tri(d, .8, rot)
    const central = (doc: SigilDoc) => analyze(doc, ctx).cores.filter(c => c.core.kind === 'derived' && c.core.sides === 6
      && Math.hypot(c.core.center.x, c.core.center.y) < .001 && Math.abs(c.core.circumR - .8 / Math.sqrt(3)) < .001)
    expect(central(d)).toHaveLength(2)
    const withOneDrawn = addShape(d, 'hex', { cx: 0, cy: 0, R: .8 / Math.sqrt(3), rot: Math.PI / 6 }).doc
    expect(central(withOneDrawn)).toHaveLength(1)
  })

  it('invalidates polygon and starglow facts when the actual boundary loses an edge', () => {
    const f = analyze(tri(tri(emptyDoc()), .6, Math.PI), ctx).features
    const rule = R.rules.must('st.starglow')
    expect(rule.evaluate(f, ctx).length).toBeGreaterThan(0)
    const g = f.active[0].geom
    expect(polygonFacts(g)?.regular?.n).toBe(3)
    const edge = g.curves.pop()!
    try {
      expect(polygonFacts(g)).toBeUndefined()
      expect(rule.evaluate(f, ctx)).toEqual([])
    } finally { g.curves.push(edge) }
    expect(polygonFacts(g)?.regular?.n).toBe(3)
    expect(rule.evaluate(f, ctx).length).toBeGreaterThan(0)
  })
})
