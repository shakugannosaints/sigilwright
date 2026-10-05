import { describe, expect, it } from 'vitest'
import '../src/content'
import { polygonFacts } from '../src/core/geometry/facts'
import { contour, sameContour } from '../src/core/geometry/contour'
import { R, definePrimitive } from '../src/core/registry'
import { TAU, dist } from '../src/core/math/vec'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures } from '../src/core/sigil/features'
import { addShape } from '../src/core/sigil/ops'
import { mirrorPair, rotationCopies } from '../src/core/sigil/patterns'
import { designIdentities } from '../src/core/sigil/sub-contract'
import { geometryMatches, symmetryGeometry } from '../src/core/sigil/symmetry-geometry'
import { rotationalOrder } from '../src/core/sigil/symmetry'
import { xfReflect, xfRotate } from '../src/core/sigil/xf'
import { axes } from '../src/content/rules/chapter6'
import { emptyDoc, type Params, type ShapeGeom, type SigilDoc } from '../src/core/sigil/types'

const ctx = defaultContext({ wardTier: 6, precision: .001, capacity: 1000, symCap: 60 })
const doc = (...items: [string, Params][]) => items.reduce((d, [prim, p]) => addShape(d, prim, p).doc, emptyDoc())
const tri = { cx: 0, cy: 0, R: .4, rot: .23 }
const freeTriangle = R.primitives.must('itri')
definePrimitive({ ...freeTriangle, id: 'test.geometric-path', geom(p) {
  return { ...freeTriangle.geom(p), family: 'curve', sides: undefined }
} })
function equivalentTriangle(p: Params, apex = 0): Params {
  const rot = p.rot + apex * TAU / 3
  return { ax: p.cx + p.R * Math.cos(rot), ay: p.cy + p.R * Math.sin(rot), rot: rot + Math.PI, h: 1.5 * p.R, w: Math.sqrt(3) * p.R / 2 }
}
const swapTriangles = (d: SigilDoc): SigilDoc => ({ ...d, shapes: d.shapes.map(s =>
  s.prim === 'tri' ? { ...s, prim: 'itri', p: equivalentTriangle(s.p, s.seq % 3), bind: undefined } : s) })

describe('geometry facts independent of tool and parameterization', () => {
  it('recognizes an unknown tool from its boundary without polygon tags or side counts', () => {
    const p = equivalentTriangle(tri, 2), d = doc(['test.geometric-path', p])
    expect(analyze(d, ctx).symmetry.n).toBe(3)
    expect(designIdentities({ d1: { doc: d } }).rotationOrder(1)).toBe(3)
    expect(polygonFacts(R.primitives.must('test.geometric-path').geom(p))!.axes).toHaveLength(3)
    const pair = doc(['test.geometric-path', p], ['tri', { ...tri, rot: tri.rot + Math.PI }],
      ['circle', { cx: 0, cy: 0, r: .4 }], ['circle', { cx: 0, cy: 0, r: .2 }])
    expect(R.named.must('named.hexagram').detect(analyze(pair, ctx).features)).not.toBeNull()
  })
  it('preserves actual ink under rotations and reflections for every ordinary registered tool', () => {
    for (const prim of R.primitives.all().filter(p => !p.nested)) {
      const p = prim.create({ x: .1, y: .15 }, { x: .3, y: .2 }, { defaultSize: .3, rot: .23 })
      for (const xf of [xfRotate(.71), xfReflect(.37)]) {
        const original = prim.geom(p).curves.map(c => c.t === 'circle'
          ? { ...c, c: xf.point(c.c) } : c.t === 'seg' ? { ...c, a: xf.point(c.a), b: xf.point(c.b) }
            : { ...c, o: xf.point(c.o), d: { x: xf.point(c.d).x - xf.point({ x: 0, y: 0 }).x, y: xf.point(c.d).y - xf.point({ x: 0, y: 0 }).y } })
        expect(sameContour(contour(original), contour(prim.geom(prim.transform(p, xf)).curves), 1e-6), prim.id).toBe(true)
      }
    }
  })
  it('derives every axis and circumcircle from the boundary, ignoring vertex order and subdivisions', () => {
    const g = R.primitives.must('tri').geom(tri), [a, b] = g.vertices
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const split: ShapeGeom = { ...g, vertices: [mid, ...g.vertices].reverse(), curves: [
      { t: 'seg' as const, a, b: mid }, { t: 'seg' as const, a: mid, b }, ...g.curves.slice(1), g.curves[1],
    ].reverse() }
    for (const shape of [g, split, ...[0, 1, 2].map(i => R.primitives.must('itri').geom(equivalentTriangle(tri, i)))]) {
      const facts = polygonFacts(shape)!
      expect(facts.regular?.n).toBe(3)
      expect(facts.axes).toHaveLength(3)
      expect(dist(facts.circum!.c, { x: 0, y: 0 })).toBeLessThan(1e-9)
      expect(facts.circum!.r).toBeCloseTo(.4, 9)
    }
    expect(polygonFacts({ ...g, curves: g.curves.slice(1) })).toBeUndefined()
    expect(polygonFacts(R.primitives.must('star').geom({ ...tri, n: 5, k: 2 }))).toBeUndefined()
  })

  it('shares uncapped rotational facts with child identities and preserves economic tool identity', () => {
    const docs = Object.fromEntries([0, 1, 2].map(i => [`d${i + 1}`, { doc: doc(['itri', equivalentTriangle(tri, i)]) }]))
    docs.d4 = { doc: doc(['tri', tri]) }
    const index = designIdentities(docs)
    for (let i = 1; i <= 3; i++) {
      expect(index.rotationOrder(i)).toBe(3)
      expect(index.identity(i)).toBe(index.identity(1))
      expect(analyze(docs[`d${i}`].doc, ctx).symmetry.n).toBe(3)
    }
    expect(index.identity(4)).not.toBe(index.identity(1))
    const high = Array.from({ length: 48 }, (_, i) => i * TAU / 48).reduce((d, a) => addShape(d, 'circle', { cx: .6 * Math.cos(a), cy: .6 * Math.sin(a), r: .02 }).doc, emptyDoc())
    expect(designIdentities({ d1: { doc: high } }).rotationOrder(1)).toBe(48)
    expect(designIdentities({ d1: { doc: doc(['circle', { cx: 0, cy: 0, r: .4 }]) } }).rotationOrder(1)).toBe(Infinity)
  })

  it('recognizes mixed-tool orbits, mirrors and repeated ink without duplicate core creation', () => {
    const seed = { ...tri, cx: .5, R: .12 }
    const orbit = [0, 1, 2].map(i => R.primitives.must('tri').transform(seed, xfRotate(i * TAU / 3)))
    const d = doc(['tri', orbit[0]], ['itri', equivalentTriangle(orbit[1], 1)], ['itri', equivalentTriangle(orbit[2], 2)])
    expect(analyze(d, ctx).symmetry.n).toBe(3)
    expect(rotationCopies(buildFeatures(d, ctx))).toHaveLength(3)
    const duplicate = addShape(d, 'itri', equivalentTriangle(orbit[0])).doc
    expect(analyze(duplicate, ctx).symmetry.n).toBe(3)
    expect(analyze(duplicate, ctx).cores.filter(c => c.core.kind === 'polygon')).toHaveLength(4)
    expect(rotationalOrder(duplicate.shapes, 12)).toBe(3)
    const reflected = R.primitives.must('tri').transform(seed, xfReflect(.7))
    const pair = doc(['tri', seed], ['itri', equivalentTriangle(reflected, 2)])
    expect(mirrorPair(buildFeatures(pair, ctx))).toHaveLength(2)
    expect(analyze(pair, ctx).symmetry.mirror).toBe(true)
    expect(analyze(doc(['itri', equivalentTriangle(seed)]), ctx).symmetry.n).toBe(1)
  })

  it('does not invent symmetry for non-equilateral geometry or reuse nearby targets', () => {
    const p = { ax: 0, ay: .4, rot: -Math.PI / 2, h: .6, w: .2 }
    expect(polygonFacts(R.primitives.must('itri').geom(p))!.axes).toHaveLength(1)
    expect(analyze(doc(['itri', p]), ctx).symmetry.n).toBe(1)
    const a = symmetryGeometry(doc(['circle', { cx: .2, cy: 0, r: .04 }], ['circle', { cx: .22, cy: 0, r: .04 }]).shapes)
    const b = symmetryGeometry(doc(['circle', { cx: .2, cy: 0, r: .04 }], ['circle', { cx: .6, cy: 0, r: .04 }]).shapes)
    expect(geometryMatches(a, b, 0, false, .03)).toBe(false)
  })

  it('uses the true circumcenter for nonregular polygon relations', () => {
    const p = { ax: 0, ay: .4, rot: -Math.PI / 2, h: .6, w: .2 }
    const g = R.primitives.must('itri').geom(p), circle = polygonFacts(g)!.circum!
    const a = analyze(doc(['itri', p], ['circle', { cx: circle.c.x, cy: circle.c.y, r: circle.r * 1.5 }]), ctx)
    expect(a.cores[0].core.rule).toBe('core.itri')
    expect(dist(a.cores[0].core.center, circle.c)).toBeLessThan(1e-9)
    expect(g.vertices.every(v => Math.abs(dist(v, circle.c) - circle.r) < 1e-9)).toBe(true)
    expect(a.lines.some(l => l.rule === 'st.echo')).toBe(true)
    const wrong = analyze(doc(['itri', p], ['circle', { cx: g.center!.x, cy: g.center!.y, r: circle.r * 1.5 }]), ctx)
    expect(wrong.lines.some(l => l.rule === 'st.echo')).toBe(false)
    const base = R.rules.must('core.itri').evaluate(a.features, ctx)[0].newCore!.base
    expect(a.cores[0].core.base).toBe(base)
  })

  it('counts an opposing group once even when its triangles share several real axes', () => {
    const d = doc(['tri', tri], ['itri', equivalentTriangle({ ...tri, rot: tri.rot + Math.PI }, 1)])
    const f = analyze(d, ctx).features
    expect(axes(f)).toHaveLength(3)
    const polygonIds = new Set(f.cores.filter(c => c.kind === 'polygon').map(c => c.id))
    const hits = R.rules.must('st.coaxis').evaluate(f, ctx).filter(h => polygonIds.has(h.core!))
    expect(hits).toHaveLength(2)
    expect(hits.every(h => h.count === 1)).toBe(true)
    expect(f.cores.filter(k => k.kind === 'polygon').map(k => k.rule)).toEqual(['core.tri', 'core.itri'])
  })

  it('uses the strongest shared axis once for a triangle with several different opposing groups', () => {
    let d = doc(['tri', tri], ['itri', equivalentTriangle({ ...tri, rot: tri.rot + Math.PI }, 1)])
    const pair = (angle: number, radius: number) => {
      for (const sign of [1, -1]) d = addShape(d, 'itri', {
        ax: sign * radius * Math.cos(angle), ay: sign * radius * Math.sin(angle),
        rot: angle + (sign === 1 ? Math.PI : 0), h: 2 * radius, w: radius / 3,
      }).doc
    }
    pair(tri.rot, .3)
    pair(tri.rot, .2)
    pair(tri.rot + TAU / 3, .25)
    const a = analyze(d, ctx), source = a.cores.find(c => c.core.shapeIds[0] === 's1')!
    const groups = axes(a.features).filter(g => g.members.some(m => m.s.id === 's1'))
    expect(groups.map(g => Math.min(g.members.filter(m => m.up).length, g.members.filter(m => !m.up).length)).sort()).toEqual([1, 2, 3])
    const hits = source.muls.filter(m => m.rule === 'st.coaxis')
    expect(hits).toHaveLength(1)
    expect(hits[0].mul).toBeCloseTo(1.9)
    expect(R.rules.must('st.coaxis').evaluate(a.features, ctx).find(h => h.core === source.core.id)?.count).toBe(3)
  })

  it('keeps interstice geometry but does not inherit shared axes from its source triangles', () => {
    const a = analyze(doc(['tri', tri], ['itri', equivalentTriangle({ ...tri, rot: tri.rot + Math.PI }, 1)]), ctx)
    const derived = a.cores.filter(c => c.core.kind === 'derived')
    expect(derived.length).toBeGreaterThan(0)
    expect(derived.some(c => c.core.element === 'water')).toBe(true)
    expect(derived.every(c => c.muls.every(m => m.rule !== 'st.coaxis'))).toBe(true)
    expect(a.cores.filter(c => c.core.kind === 'polygon').every(c => c.muls.some(m => m.rule === 'st.coaxis'))).toBe(true)
  })

  for (const named of R.named.all().filter(n => n.sample && n.sample().shapes.some(s => s.prim === 'tri'))) {
    it(`preserves ${named.id} when every triangle is drawn with another tool/apex`, () => {
      const original = named.sample!(), alternative = swapTriangles(original)
      expect(named.detect(analyze(original, ctx).features), 'original sample').not.toBeNull()
      expect(named.detect(analyze(alternative, ctx).features), 'same geometry via another tool').not.toBeNull()
      const originalCores = analyze(original, ctx).cores.filter(c => c.core.kind === 'polygon')
      expect(originalCores.filter(c => c.core.rule === 'core.tri')).toHaveLength(original.shapes.filter(s => s.prim === 'tri' && !s.guide).length)
    })
  }
})
