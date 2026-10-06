import { describe, expect, it } from 'vitest'
import '../src/content'
import { R, definePrimitive } from '../src/core/registry'
import { boundaryIndex } from '../src/core/geometry/entities'
import { contour, sameContour } from '../src/core/geometry/contour'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures } from '../src/core/sigil/features'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params, type ShapeGeom, type SigilDoc } from '../src/core/sigil/types'
import { concurrences } from '../src/content/rules/chapter6'
import { BAL } from '../src/content/economy/balance'
import { packPreview, pointTransfers, unpackPreview } from '../src/ui/studio/preview'
import { symmetryGeometry, geometryMatches } from '../src/core/sigil/symmetry-geometry'
import { xfRotate, xfReflect } from '../src/core/sigil/xf'
import { Game } from '../src/core/economy/game'

const ctx = defaultContext({ wardTier: 6, precision: .001, capacity: 1000 })
const tri = { cx: 0, cy: 0, R: .5, rot: Math.PI / 2 }
const eq = { ax: 0, ay: .5, rot: -Math.PI / 2, h: .75, w: Math.sqrt(3) / 4 }
const add = (d: SigilDoc, prim: string, p: Params) => addShape(d, prim, p).doc
const glyph = (prim: string, p: Params) => add(emptyDoc(), prim, p)
function strokes(g: ShapeGeom, d = emptyDoc(), split = false): SigilDoc {
  for (const c of g.curves) if (c.t === 'seg') {
    const m = { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 }
    for (const [a, b] of split ? [[c.a, m], [c.b, m]] : [[c.b, c.a]]) d = add(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y })
  }
  return d
}
const outlines = (d: SigilDoc) => boundaryIndex(buildFeatures(d, ctx))
const coreSummary = (a: ReturnType<typeof analyze>) => a.cores.map(k => [k.core.element, k.core.base, k.value, k.muls.map(m => [m.rule, m.mul])])

describe('shared boundary entities and independent production licences', () => {
  it.each(['tri', 'square', 'pent', 'hex'])('acquires the same complete %s boundary from split, reversed strokes', prim => {
    const p = { ...tri, rot: .21 }, g = R.primitives.must(prim).geom(p)
    const direct = outlines(glyph(prim, p)).polygons, joined = outlines(strokes(g, emptyDoc(), true)).polygons
    const equal = joined.filter(e => sameContour(contour(e.geom.curves), contour(g.curves), 1e-6))
    expect(equal).toHaveLength(1)
    expect(equal[0].polygon?.regular?.n).toBe(direct[0].polygon?.regular?.n)
    expect(equal[0].polygon?.axes).toHaveLength(direct[0].polygon!.axes.length)
    expect(equal[0].sourceIds).toHaveLength(g.curves.length * 2)
    expect(equal[0].directIds).toEqual([])
  })

  it('discovers a line-built pentagon without granting an unlicensed aether core', () => {
    const d = strokes(R.primitives.must('pent').geom(tri))
    const discovery = analyze(d, { ...ctx, ruleState: id => id === 'core.pent' ? 'unknown' : 'mastered' })
    expect(discovery.unknown).toContain('core.pent')
    expect(discovery.cores).toHaveLength(0)
    expect(analyze(d, ctx).cores).toHaveLength(0)
    expect(analyze(d, { ...ctx, wardTier: 2 }).unknown).not.toContain('core.pent')
    expect(discovery.lines.find(l => l.rule === 'core.pent')?.highlight.sort()).toEqual(d.shapes.map(s => s.id).sort())
  })

  it('keeps line-built cores behind interstice mastery, with their existing fractional base', () => {
    const d = strokes(R.primitives.must('tri').geom(tri))
    expect(analyze(d, { ...ctx, wardTier: 1 }).cores).toHaveLength(0)
    expect(analyze(d, { ...ctx, ruleState: id => id === 'core.interstice' ? 'unknown' : 'mastered' }).cores).toHaveLength(0)
    const cores = analyze(d, ctx).cores
    expect(cores).toHaveLength(1)
    expect(cores[0].core.kind).toBe('derived')
    expect(cores[0].core.base).toBeCloseTo(.1 * BAL.rules.interstice.base, 12)
    expect(cores[0].core.geometryId).toBeDefined()
  })

  it('settles equilateral and isosceles aliases once, independent of drawing order', () => {
    const base = analyze(glyph('tri', tri), ctx)
    for (const d of [add(glyph('tri', tri), 'itri', eq), add(glyph('itri', eq), 'tri', tri)]) {
      const a = analyze(d, ctx)
      expect(a.features.shapes).toHaveLength(2)
      expect(a.features.active).toHaveLength(1)
      expect(a.cores).toHaveLength(1)
      expect(coreSummary(a)).toEqual(coreSummary(base))
      expect(a.junctions).toBe(0)
      expect(a.cores[0].core.shapeIds).toEqual(['s1', 's2'])
      expect(a.load).toBeCloseTo(1.2, 3)
      expect(a.expandedLoad).toBeCloseTo(1.2, 3)
    }
  })

  it('selects the strongest learned method for one boundary without requiring its drawing tool', () => {
    const tuned = { ...ctx, tune: (id: string, fallback: number) => id === 'core.itri.v' ? .7 : fallback }
    const a = analyze(glyph('tri', tri), tuned)
    expect(a.cores).toHaveLength(1)
    expect(a.cores[0].core.rule).toBe('core.itri')
    expect(a.cores[0].core.base).toBe(.7)
    const locked = analyze(glyph('itri', eq), { ...tuned, ruleState: id => id === 'core.itri' ? 'unknown' : 'mastered' })
    expect(locked.cores[0].core.rule).toBe('core.tri')
    expect(locked.cores[0].core.base).toBe(.1)
  })

  it('merges a full assembled copy while retaining every original editing object', () => {
    const d = glyph('tri', tri), repeated = strokes(R.primitives.must('tri').geom(tri), d)
    const base = analyze(d, ctx), a = analyze(repeated, ctx)
    expect(a.features.shapes).toHaveLength(4)
    expect(a.shapesActive).toBe(1)
    expect(coreSummary(a)).toEqual(coreSummary(base))
    expect(a.total).toBeCloseTo(base.total, 12)
    expect(a.features.points).toHaveLength(base.features.points.length)
    expect(a.cores[0].core.shapeIds).toHaveLength(4)
    expect(repeated.shapes.every(s => s.prim === 'tri' || s.prim === 'segment')).toBe(true)
  })

  it('recognizes the same hexagram and star glow for complete glyphs and assembled outlines', () => {
    const opposing = { ...tri, rot: tri.rot + Math.PI }
    const circles = (d: SigilDoc) => add(add(d, 'circle', { cx: 0, cy: 0, r: .5 }), 'circle', { cx: 0, cy: 0, r: .25 })
    const direct = circles(add(glyph('tri', tri), 'tri', opposing))
    const joined = circles(strokes(R.primitives.must('tri').geom(opposing), strokes(R.primitives.must('tri').geom(tri))))
    for (const d of [direct, joined]) {
      const a = analyze(d, ctx)
      expect(a.named.map(n => n.id)).toContain('named.hexagram')
      expect(a.lines.find(l => l.rule === 'st.starglow')?.active).toBe(true)
      expect(a.lines.find(l => l.rule === 'st.coaxis')?.count).toBe(2)
      expect(a.lines.flatMap(l => l.highlight).every(id => id === 'ward' || d.shapes.some(s => s.id === id))).toBe(true)
    }
    // Recognition equality does not erase the existing production licence policy.
    expect(analyze(joined, ctx).cores.some(k => k.core.kind === 'polygon')).toBe(false)
  })

  it.each([[5, 2], [7, 2], [7, 3], [8, 3]])('derives actual star %s/%s facts from strokes', (n, k) => {
    const g = R.primitives.must('star').geom({ ...tri, n, k })
    const d = outlines(glyph('star', { ...tri, n, k })).stars
    const joined = outlines(strokes(g, emptyDoc(), true)).stars
    expect(d).toHaveLength(1); expect(joined).toHaveLength(1)
    expect(joined[0].geom.star?.n).toBe(n); expect(joined[0].geom.star?.k).toBe(k)
    expect(sameContour(contour(joined[0].geom.curves), contour(d[0].geom.curves), 1e-6)).toBe(true)
    const inner = (g: ShapeGeom) => contour(g.star!.inner.map((a, i, vs) => ({ t: 'seg', a, b: vs[(i + 1) % vs.length] })))
    expect(sameContour(inner(joined[0].geom), inner(d[0].geom), 1e-6)).toBe(true)
  })

  it('does not bridge gaps, guides, invalid strokes, or nearby distinct outlines', () => {
    const d = strokes(R.primitives.must('tri').geom(tri))
    const open = { ...d, shapes: d.shapes.slice(1) }
    expect(outlines(open).polygons).toHaveLength(0)
    expect(outlines({ ...d, shapes: d.shapes.map((s, i) => i === 0 ? { ...s, guide: true } : s) }).polygons).toHaveLength(0)
    const miss = add(glyph('tri', tri), 'itri', { ...eq, ax: .00001 })
    expect(outlines(miss).polygons).toHaveLength(2)
  })

  it('finds closed paths despite a diagonal or an attached dangling stroke', () => {
    const g = R.primitives.must('pent').geom(tri), d = strokes(g)
    const attached = add(d, 'segment', { x1: g.vertices[0].x, y1: g.vertices[0].y, x2: 0, y2: 0 })
    const diagonal = add(d, 'segment', { x1: g.vertices[0].x, y1: g.vertices[0].y, x2: g.vertices[2].x, y2: g.vertices[2].y })
    for (const drawing of [attached, diagonal]) expect(outlines(drawing).polygons.filter(e => e.polygon?.regular?.n === 5)).toHaveLength(1)
  })

  it('preserves source strokes outside a coincident complete path', () => {
    const primitive = R.primitives.must('tri')
    definePrimitive({ ...primitive, id: 'test.outline-spur', geom: p => {
      const g = primitive.geom(p)
      return { ...g, curves: [...g.curves, { t: 'seg', a: g.vertices[0], b: { x: 0, y: 0 } }] }
    } })
    const d = add(glyph('tri', tri), 'test.outline-spur', tri)
    const a = analyze(d, ctx)
    expect(a.features.active.map(s => s.id)).toContain('s2')
    expect(a.features.active.find(s => s.id === 's2')?.geom.curves).toHaveLength(4)
  })

  it('derives a whole source outline from actual strokes when optional metadata is absent', () => {
    const primitive = R.primitives.must('tri')
    definePrimitive({ ...primitive, id: 'test.no-boundary-metadata', geom: p => ({ ...primitive.geom(p),
      family: 'segment', vertices: [], sides: undefined, center: { x: .2, y: .2 }, radius: 4 }) })
    const d = glyph('test.no-boundary-metadata', tri), a = analyze(d, ctx)
    expect(boundaryIndex(a.features).polygons[0].directIds).toEqual(['s1'])
    expect(a.cores).toHaveLength(1)
    expect(a.cores[0].core.sides).toBe(3)
    expect(a.cores[0].core.center.x).toBeCloseTo(0, 12)
    expect(a.cores[0].core.center.y).toBeCloseTo(0, 12)
    expect(a.cores[0].core.rule).toBe('core.tri')
  })

  it('retains distinct boundary membership through the worker protocol and only returns editor IDs', () => {
    const d = strokes(R.primitives.must('tri').geom(tri))
    const a = analyze(d, ctx), reply = packPreview(1, a)
    const restored = unpackPreview(structuredClone(reply, { transfer: pointTransfers(reply.points) }))
    expect(reply.points.geometryIds?.byteLength).toBe(0)
    expect(restored.features.points).toEqual(a.features.points)
    expect(concurrences(restored.features)).toEqual(concurrences(a.features))
    const e = boundaryIndex(restored.features).polygons[0]
    expect(e.sourceIds.sort()).toEqual(d.shapes.map(s => s.id).sort())
    expect(e.id.startsWith('boundary:')).toBe(true)
  })

  it('uses assembled outlines for rotational and reflected child geometry without flattening references', () => {
    let mixed = emptyDoc()
    const seed = { ...tri, cx: .45, R: .15 }
    for (let i = 0; i < 3; i++) {
      const p = R.primitives.must('tri').transform(seed, xfRotate(i * Math.PI * 2 / 3))
      mixed = i === 0 ? add(mixed, 'tri', p) : strokes(R.primitives.must('tri').geom(p), mixed, true)
    }
    expect(analyze(mixed, ctx).symmetry.n).toBe(3)
    const g = R.primitives.must('tri').geom(tri), d = strokes(g)
    const native = symmetryGeometry(glyph('tri', tri).shapes), joined = symmetryGeometry(d.shapes)
    expect(joined.order).toBe(3)
    for (const angle of [0, Math.PI * 2 / 3]) expect(geometryMatches(native, joined, angle)).toBe(true)
    const reflected = { ...d, shapes: d.shapes.map(s => ({ ...s, p: R.primitives.must(s.prim).transform(s.p, xfReflect(.37)) })) }
    expect(geometryMatches(joined, symmetryGeometry(reflected.shapes), .74, true)).toBe(true)
    expect(geometryMatches(joined, { ...joined, shapes: joined.shapes.slice(1) }, 0)).toBe(false)
  })

  it('does not reward coincident triangle tools with maximal research coefficients', () => {
    const game = new Game(); game.state.ward = 6
    game.state.research = R.research.all().map(r => r.id)
    game.state.researchLv = Object.fromEntries(R.research.all().map(r => [r.id, r.levels ?? 1]))
    game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); game.invalidate()
    const d = add(add(glyph('tri', tri), 'tri', { ...tri, rot: tri.rot + Math.PI }), 'circle', { cx: 0, cy: 0, r: .25 })
    const duplicate = add(add(d, 'itri', eq), 'itri', R.primitives.must('itri').transform(eq, xfRotate(Math.PI)))
    const a = game.analyzeDoc(d), b = game.analyzeDoc(duplicate)
    expect(b.total).toBeCloseTo(a.total, 10)
    expect(b.cores).toHaveLength(a.cores.length)
    expect(b.lines.find(l => l.rule === 'st.concur')).toBeUndefined()
    expect(b.junctions).toBe(a.junctions)
    expect(b.lines.find(l => l.rule === 'st.coaxis')?.count).toBe(a.lines.find(l => l.rule === 'st.coaxis')?.count)
  })
})
