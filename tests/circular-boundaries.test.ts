import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { arcInfo } from '../src/content/primitives/curves'
import { boundaryIndex } from '../src/core/geometry/entities'
import { INK_EPS } from '../src/core/geometry/contour'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'
import { importDesignPackage } from '../src/core/save/designPackage'

const ctx = defaultContext({ wardTier: 6, precision: .01, capacity: 1000 })
const line = (doc: SigilDoc, rule = 'st.width') => analyze(doc, ctx).lines.find(l => l.rule === rule)
const sample = () => {
  const d = R.named.must('named.reuleaux').sample!()
  return { ...d, shapes: d.shapes.map(s => ({ ...s, p: R.primitives.must(s.prim).transform(s.p, {
    point: p => ({ x: p.x * .45, y: p.y * .45 }), angle: a => a, scale: .45,
  }) })) }
}
function replaceArcs(doc: SigilDoc, draw: (d: SigilDoc, p: SigilDoc['shapes'][number]['p']) => SigilDoc) {
  return doc.shapes.reduce((d, s) => s.prim === 'arc' ? draw(d, s.p) : addShape(d, s.prim, s.p).doc, emptyDoc())
}
const circleVersion = () => replaceArcs(sample(), (d, p) => {
  const a = arcInfo(p)
  return addShape(d, 'circle', { cx: a.c.x, cy: a.c.y, r: a.r }).doc
})
const segmentVersion = () => replaceArcs(sample(), (d, p) => {
  for (const c of R.primitives.must('arc').geom(p).curves) if (c.t === 'seg')
    d = addShape(d, 'segment', { x1: c.b.x, y1: c.b.y, x2: c.a.x, y2: c.a.y }).doc
  return d
})

describe('circular evidence is independent of source tools', () => {
  it('does not turn the reported 179-shape player package into a constant-width witness', () => {
    const code = readFileSync(new URL('./fixtures/width-player-code.txt', import.meta.url), 'utf8')
    const doc = importDesignPackage(code).designs[0].doc
    expect(doc.shapes).toHaveLength(179)
    expect(analyze(doc, { ...ctx, precision: .02 }).lines.some(l => l.rule === 'st.width')).toBe(false)
  })
  it('uses the short arcs already present in complete circles, including named recognition', () => {
    const d = circleVersion(), a = analyze(d, ctx)
    expect(line(d)?.mul).toBe(line(sample())?.mul)
    expect(a.named.map(n => n.id)).toContain('named.reuleaux')
    const support = a.lines.find(l => l.rule === 'st.width')!.highlight
    expect(support).toEqual(expect.arrayContaining(d.shapes.map(s => s.id)))
  })

  it('accepts reversed, split arcs without counting artificial smooth seams', () => {
    const d = replaceArcs(sample(), (d, p) => {
      const A = arcInfo(p), m = A.path[Math.floor(A.path.length / 2)]
      for (const [a, b] of [[A.a, m], [m, A.b]]) {
        const chord = Math.hypot(b.x - a.x, b.y - a.y), h = Math.sign(p.h) * (A.r - Math.sqrt(A.r ** 2 - chord ** 2 / 4))
        d = addShape(d, 'arc', { x1: b.x, y1: b.y, x2: a.x, y2: a.y, h: -h }).doc
      }
      return d
    })
    expect(line(d)?.mul).toBe(line(sample())?.mul)
    expect(line(d, 'st.stream')?.mul).toBe(line(sample(), 'st.stream')?.mul)
  })

  it('accepts the identical sampled boundary supplied by ordinary segments', () => {
    const d = segmentVersion()
    expect(line(d)?.mul).toBe(line(sample())?.mul)
    expect(line(d, 'st.stream')?.mul).toBe(line(sample(), 'st.stream')?.mul)
    expect(analyze(d, ctx).named.map(n => n.id)).toContain('named.reuleaux')
  })

  it('accepts subdivisions of sampled edges without treating their midpoints as circle samples', () => {
    let d = segmentVersion().shapes.reduce((doc, s) => {
      if (s.prim !== 'segment') return addShape(doc, s.prim, s.p).doc
      const { x1, y1, x2, y2 } = s.p, x = (x1 + x2) / 2, y = (y1 + y2) / 2
      doc = addShape(doc, 'segment', { x1: x, y1: y, x2: x1, y2: y1 }).doc
      return addShape(doc, 'segment', { x1: x2, y1: y2, x2: x, y2: y }).doc
    }, emptyDoc())
    expect(line(d)?.mul).toBe(line(sample())?.mul)
    const { x1, y1 } = d.shapes.find(s => s.prim === 'segment')!.p
    d = addShape(d, 'segment', { x1, y1, x2: x1 + .045, y2: y1 + .02 }).doc
    expect(line(d)?.mul).toBe(line(sample())?.mul)
  })

  it('does not infer a short arc from a chord, a major arc or a missing piece', () => {
    const chord = replaceArcs(sample(), (d, p) => addShape(d, 'segment', { x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 }).doc)
    const major = replaceArcs(sample(), (d, p) => {
      const chord2 = (p.x2 - p.x1) ** 2 + (p.y2 - p.y1) ** 2
      return addShape(d, 'arc', { ...p, h: -chord2 / (4 * p.h) }).doc
    })
    const gap = segmentVersion(); gap.shapes.splice(5, 1)
    for (const d of [chord, major, gap]) expect(line(d)).toBeUndefined()
  })

  it('does not fill an internal gap using the wider contact tolerance', () => {
    const gap = .0004
    expect(gap).toBeGreaterThan(INK_EPS)
    expect(gap).toBeLessThan(analyze(sample(), ctx).features.tol)
    let first = true
    const d = replaceArcs(sample(), (d, p) => {
      if (!first) return addShape(d, 'arc', p).doc
      first = false
      const A = arcInfo(p), start = Math.atan2(A.a.y - A.c.y, A.a.x - A.c.x)
      const point = (angle: number) => ({ x: A.c.x + A.r * Math.cos(angle), y: A.c.y + A.r * Math.sin(angle) })
      const middle = start + A.sweep / 2, delta = Math.sign(A.sweep) * gap / (2 * A.r)
      for (const [a, b] of [[A.a, point(middle - delta)], [point(middle + delta), A.b]]) {
        const chord = Math.hypot(b.x - a.x, b.y - a.y)
        const h = Math.sign(p.h) * (A.r - Math.sqrt(A.r ** 2 - chord ** 2 / 4))
        d = addShape(d, 'arc', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, h }).doc
      }
      return d
    })
    expect(line(d)).toBeUndefined()
  })

  it('keeps equivalent witnesses after rotation, translation and reflection', () => {
    const transform = (d: SigilDoc): SigilDoc => ({ ...d, shapes: d.shapes.map(s => ({ ...s,
      p: R.primitives.must(s.prim).transform(s.p, {
        point: p => ({ x: .08 + p.x * Math.cos(.37) + p.y * Math.sin(.37),
          y: -.04 + p.x * Math.sin(.37) - p.y * Math.cos(.37) }),
        angle: a => .37 - a, scale: 1,
      }),
    })) })
    for (const d of [sample(), circleVersion(), segmentVersion()])
      expect(line(transform(d))?.mul).toBe(line(sample())?.mul)
  })

  it('keeps precision, guide and ward gates, and never creates a core licence', () => {
    const d = circleVersion()
    expect(line({ ...d, shapes: d.shapes.map(s => s.prim === 'circle' ? { ...s, guide: true } : s) })).toBeUndefined()
    expect(analyze(d, { ...ctx, wardTier: 3 }).lines.some(l => l.rule === 'st.width')).toBe(false)
    expect(analyze(segmentVersion(), { ...ctx, precision: .05 }).lines.some(l => l.rule === 'st.width')).toBe(false)
    const outline = d.shapes.reduce((doc, s) => {
      if (s.prim !== 'tri') return addShape(doc, s.prim, s.p).doc
      for (const c of R.primitives.must('tri').geom(s.p).curves) if (c.t === 'seg')
        doc = addShape(doc, 'segment', { x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y }).doc
      return doc
    }, emptyDoc())
    expect(analyze(outline, { ...ctx, ruleState: id => id === 'core.interstice' ? 'unknown' : 'mastered' }).cores).toEqual([])
    expect(line(outline)).toBeDefined()
    const outside = { ...d, shapes: d.shapes.map(s => s.prim === 'circle' ? { ...s, p: { ...s.p, cx: s.p.cx + 2 } } : s) }
    expect(line(outside)).toBeUndefined()
  })

  it('does not multiply relations for duplicated circular evidence', () => {
    const d = circleVersion(), duplicate = structuredClone(d)
    for (const s of d.shapes.filter(s => s.prim === 'circle')) duplicate.shapes.push({ ...s, id: `copy:${s.id}`, seq: duplicate.nextSeq++ })
    expect(line(duplicate)?.mul).toBe(line(d)?.mul)
    expect(analyze(duplicate, ctx).features.circles).toHaveLength(4)
  })

  it('gives a circle and a circle assembled from semicircles identical stream and circle relations', () => {
    const base = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    const circle = addShape(base, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    let arcs = addShape(base, 'arc', { x1: -.3, y1: 0, x2: .3, y2: 0, h: .3 }).doc
    arcs = addShape(arcs, 'arc', { x1: .3, y1: 0, x2: -.3, y2: 0, h: .3 }).doc
    for (const rule of ['st.stream', 'st.circum']) expect(line(arcs, rule)?.mul).toBe(line(circle, rule)?.mul)
    expect(analyze(arcs, ctx).features.circles).toHaveLength(2)
    expect(line(arcs, 'st.circum')?.highlight).toEqual(expect.arrayContaining(['s1', 's2', 's3']))
    const f = analyze(arcs, ctx).features
    expect(R.rules.must('st.circum').evaluate(f, ctx)[0].highlight).toEqual(expect.arrayContaining(['s1', 'boundary:0']))
    expect(boundaryIndex(f).outlines.find(e => e.geom.family === 'circle')!.sourceIds).toEqual(['s2', 's3'])
  })

  it('recognizes taiji from reversed semicircles drawn as ordinary sample edges', () => {
    const sample = R.named.must('named.c.taiji').sample!()
    const d = replaceArcs(sample, (d, p) => {
      for (const c of R.primitives.must('arc').geom(p).curves) if (c.t === 'seg')
        d = addShape(d, 'segment', { x1: c.b.x, y1: c.b.y, x2: c.a.x, y2: c.a.y }).doc
      return d
    })
    expect(analyze(d, ctx).named.map(n => n.id)).toContain('named.c.taiji')
  })

  it('learns concentric rings from three assembled circles, with no implicit ward licence', () => {
    const rings = (count: number) => {
      let d = emptyDoc()
      for (const r of [.2, .4, .6].slice(0, count)) {
        d = addShape(d, 'arc', { x1: -r, y1: 0, x2: r, y2: 0, h: r }).doc
        d = addShape(d, 'arc', { x1: r, y1: 0, x2: -r, y2: 0, h: r }).doc
      }
      return d
    }
    expect(R.techniques.must('t.ring').detect(analyze(rings(3), ctx).features)).not.toBeNull()
    expect(R.techniques.must('t.ring').detect(analyze(rings(2), ctx).features)).toBeNull()
    let wardCopy = rings(2)
    for (const direction of [1, -1]) wardCopy = addShape(wardCopy, 'arc', {
      x1: -direction, y1: 0, x2: direction, y2: 0, h: 1,
    }).doc
    const wardFeatures = analyze(wardCopy, ctx).features
    expect(wardFeatures.circles).toHaveLength(3)
    expect(R.techniques.must('t.ring').detect(wardFeatures)).toBeNull()
  })

  it('recognizes circular curios from complete circular evidence, not incomplete arcs', () => {
    const d = R.named.must('named.c.eye').sample!()
    const halves = d.shapes.reduce((doc, s) => {
      const { cx, cy, r } = s.p
      doc = addShape(doc, 'arc', { x1: cx - r, y1: cy, x2: cx + r, y2: cy, h: r }).doc
      return addShape(doc, 'arc', { x1: cx + r, y1: cy, x2: cx - r, y2: cy, h: r }).doc
    }, emptyDoc())
    expect(analyze(halves, ctx).named.map(n => n.id)).toContain('named.c.eye')
    expect(analyze({ ...halves, shapes: halves.shapes.slice(0, -1) }, ctx).named.map(n => n.id)).not.toContain('named.c.eye')
  })

  it('preserves real child rings without flattening or merging different referenced bodies', () => {
    let d = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    for (const did of [1, 2]) d = addShape(d, 'sub', { did, cx: 0, cy: 0, r: .3, rot: 0 }).doc
    const a = analyze(d, ctx)
    expect(a.features.active.filter(s => s.prim === 'sub')).toHaveLength(2)
    expect(a.features.circles.filter(c => c.id !== 'ward')).toHaveLength(2)
    expect(a.lines.find(l => l.rule === 'st.circum')?.mul).toBe(5)
    expect(a.named.map(n => n.id)).not.toContain('named.c.rings')
    const added = addShape(d, 'circle', { cx: 0, cy: 0, r: .3 }), mixed = analyze(added.doc, ctx)
    expect(mixed.features.circles.filter(c => c.id !== 'ward')).toHaveLength(3)
    expect(boundaryIndex(mixed.features).outlines.find(e => e.geom.family === 'circle')!.directIds).toEqual([added.id])
  })

  it('revalidates mutable geometry and preserves equivalent evidence in worker transport', () => {
    const a = analyze(sample(), ctx), f = a.features, rule = R.rules.must('st.width')
    const initial = rule.evaluate(f, ctx), arc = f.active.find(s => s.geom.arc)!
    const edge = arc.geom.curves.splice(4, 1)[0]
    expect(rule.evaluate(f, ctx)).toEqual([])
    arc.geom.curves.splice(4, 0, edge)
    expect(rule.evaluate(f, ctx)).toEqual(initial)
    const preview = unpackPreview(structuredClone(packPreview(1, analyze(circleVersion(), ctx))))
    expect(rule.evaluate(preview.features, ctx)).toHaveLength(1)
    expect(R.named.must('named.reuleaux').detect(preview.features)).not.toBeNull()
  })
})
