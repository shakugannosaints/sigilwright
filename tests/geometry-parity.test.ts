import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext, sortedRules } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type AnalyzeContext, type Features, type Params, type RuleHit, type SigilDoc } from '../src/core/sigil/types'
import { xfRotate } from '../src/core/sigil/xf'
import { boundaryIndex, withBoundaries } from '../src/core/geometry/entities'
import { contour, sameContour } from '../src/core/geometry/contour'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { detectCurioUncached } from '../src/content/named/curios'
import { postElementDoc } from '../src/content/testing/postElementPresets'
import { processingExamples } from './fixtures/processingExamples'

const CTX = defaultContext({ wardTier: 6, capacity: 10000, precision: .0001, symCap: 60, junctionCap: 1000, tune:(id,f)=>id.startsWith('elements.')?1:f })
type Variant = 'edges' | 'split' | 'uneven' | 'mixed' | 'reordered'

/** Change only the editing factorization; leave sampled curves and child references intact. */
function factor(doc: SigilDoc, variant: Variant): SigilDoc {
  let d: SigilDoc = { ...emptyDoc(), ins: doc.ins }
  const shapes = variant === 'reordered' ? [...doc.shapes].reverse() : doc.shapes
  for (const [i, s] of shapes.entries()) {
    const def = R.primitives.must(s.prim), g = def.geom(s.p)
    const replace = variant !== 'reordered' && !def.nested && !g.arc && !g.curve &&
      g.curves.every(c => c.t === 'seg') && (s.prim !== 'segment' || variant === 'split' || variant === 'uneven') &&
      (variant !== 'mixed' || i % 2 === 0)
    const opts = { guide: s.guide }
    if (!replace) { d = addShape(d, s.prim, s.p, opts).doc; continue }
    for (const c of g.curves) if (c.t === 'seg') {
      const mid = { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 }
      const q = (t: number) => ({ x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t })
      const parts = variant === 'split' ? [[c.b, mid], [mid, c.a]] : variant === 'uneven'
        ? [[c.b, q(.63)], [q(.63), q(.31)], [q(.31), c.a]] : [[c.b, c.a]]
      for (const [a, b] of parts) d = addShape(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, opts).doc
    }
  }
  return d
}
const names = (a: ReturnType<typeof analyze>) => a.named.map(n => n.id).sort()
const variants: Variant[] = ['edges', 'split', 'uneven', 'mixed', 'reordered']

describe('registered named figures and curios · equivalent editing geometry', () => {
  for (const named of R.named.all()) for (const variant of variants) {
    it(`${named.id} · ${variant}`, () => {
      const doc = named.sample!(), base = analyze(doc, CTX), changed = analyze(factor(doc, variant), CTX)
      expect(names(base), 'original registered sample').toContain(named.id)
      expect(names(changed), `${named.id} ${variant}`).toEqual(names(base))
      const originals = boundaryIndex(base.features).outlines, assembled = boundaryIndex(changed.features).outlines
      expect(assembled.length, `extra boundaries for ${named.id} ${variant}`).toBe(originals.length)
      for (const e of originals) {
        const equal = assembled.filter(t => sameContour(contour(t.geom.curves), contour(e.geom.curves), 1e-6))
        expect(equal, `missing boundary ${e.id} for ${named.id} ${variant}`).toHaveLength(1)
        expect(equal[0].polygon?.regular?.n).toBe(e.polygon?.regular?.n)
        expect(equal[0].polygon?.axes.length).toBe(e.polygon?.axes.length)
        expect(equal[0].geom.star?.n).toBe(e.geom.star?.n)
        expect(equal[0].geom.star?.k).toBe(e.geom.star?.k)
      }
      for (const n of changed.named) expect(n.highlight.every(id => changed.features.byId.has(id)), n.id).toBe(true)
      if (named.minor) expect(named.detect(changed.features)?.slice().sort())
        .toEqual(detectCurioUncached(named.id, changed.features)?.slice().sort())
    })
  }
  it('keeps recognition after a whole drawing rotation', () => {
    for (const named of R.named.all()) {
      const sample = named.sample!(), xf = xfRotate(.173)
      const doc = { ...sample, shapes: sample.shapes.map(s => ({ ...s, p: R.primitives.must(s.prim).transform(s.p, xf) })) }
      expect(names(analyze(factor(doc, 'split'), CTX)), named.id).toContain(named.id)
    }
  })
  it('never recognises any named figure or curio from guide strokes alone', () => {
    for (const n of R.named.all()) {
      const d = n.sample!(), guided = { ...d, shapes: d.shapes.map(s => ({ ...s, guide: true })) }
      expect(names(analyze(factor(guided, 'uneven'), CTX)), n.id).toEqual([])
    }
  })
  it('does not close missing or visibly gapped edges into polygon facts', () => {
    const d = factor(poly(emptyDoc(), 'pent', .5, 0, 0, .2), 'edges')
    expect(boundaryIndex(analyze({ ...d, shapes: d.shapes.slice(1) }, CTX).features).polygons).toEqual([])
    const broken = { ...d, shapes: d.shapes.map((s, i) => i === 0 ? { ...s, p: { ...s.p,
      x2: s.p.x1 + (s.p.x2 - s.p.x1) * .98, y2: s.p.y1 + (s.p.y2 - s.p.y1) * .98 } } : s) }
    expect(boundaryIndex(analyze(broken, CTX).features).polygons).toEqual([])
  })
  it('preserves other proven boundary corners when folding a complete assembled copy', () => {
    const source = R.named.must('named.golden').sample!(), mixed = factor(source, 'mixed')
    const star = source.shapes.find(s => s.prim === 'star')!
    let repeated = mixed
    for (const c of R.primitives.must(star.prim).geom(star.p).curves) if (c.t === 'seg')
      repeated = add(repeated, 'segment', { x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y })
    const a = analyze(mixed, CTX), b = analyze(repeated, CTX)
    expect(names(b)).toEqual(names(a))
    const originals = boundaryIndex(a.features).outlines, copies = boundaryIndex(b.features).outlines
    expect(copies).toHaveLength(originals.length)
    for (const e of originals) expect(copies.filter(t => sameContour(contour(t.geom.curves), contour(e.geom.curves), 1e-6))).toHaveLength(1)
    // Discarded fragments remain editable and their provenance stays live.
    expect([...b.features.aliases!.keys()].every(id => b.features.byId.get(id)?.active)).toBe(true)
  })
  for (const named of R.named.all()) it(`${named.id} · reordered complete settlement`, () => {
    const d = named.sample!(), a = analyze(d, CTX), b = analyze(factor(d, 'reordered'), CTX)
    expect(Object.fromEntries(Object.entries(b.output).map(([e, v]) => [e, round(v)])))
      .toEqual(Object.fromEntries(Object.entries(a.output).map(([e, v]) => [e, round(v)])))
    expect([round(b.load), round(b.expandedLoad), round(b.m), round(b.T)])
      .toEqual([round(a.load), round(a.expandedLoad), round(a.m), round(a.T)])
  })
})

describe('production licences and open cores', () => {
  it.each(['tri', 'square', 'hex'])('retains the %s interstice base after splitting every side', prim => {
    const doc = poly(emptyDoc(), prim, .5, 0, 0, .2)
    const a = analyze(factor(doc, 'edges'), CTX), b = analyze(factor(doc, 'split'), CTX)
    expect(b.cores).toHaveLength(a.cores.length)
    expect(b.cores.map(k => [k.core.kind, k.core.element, round(k.core.base), round(k.value)]))
      .toEqual(a.cores.map(k => [k.core.kind, k.core.element, round(k.core.base), round(k.value)]))
    expect(b.cores.every(k => k.core.kind === 'derived')).toBe(true)
  })
  it('keeps full radial extent and one reward per direction when spokes are subdivided', () => {
    let d = emptyDoc()
    for (let i = 0; i < 8; i++) d = add(d, 'segment', { x1: 0, y1: 0, x2: .6 * Math.cos(i * Math.PI / 4), y2: .6 * Math.sin(i * Math.PI / 4) })
    const ctx = { ...CTX, ruleState: (id: string) => id === 'core.interstice' ? 'unknown' as const : 'mastered' as const }
    const a = analyze(d, ctx), b = analyze(factor(d, 'split'), ctx)
    expect(a.cores).toHaveLength(1)
    expect(b.cores).toHaveLength(1)
    expect(b.cores[0].core.sides).toBe(8)
    expect(b.cores[0].core.circumR).toBeCloseTo(.6, 10)
    expect(b.cores[0].core.base).toBe(a.cores[0].core.base)
    expect(b.total).toBeCloseTo(a.total, 10)
  })
  it('retains source-based anchoring costs instead of silently changing the load policy', () => {
    const doc = poly(emptyDoc(), 'tri', .5), a = analyze(doc, CTX), b = analyze(factor(doc, 'edges'), CTX)
    expect(a.lines.find(l => l.rule === 'ld.anchor')).toBeUndefined()
    expect(b.lines.find(l => l.rule === 'ld.anchor')?.count).toBe(3)
    // Segment endpoints support one another; a complete lone polygon has no
    // independent support. Geometric recognition does not waive stroke costs.
    expect(b.features.active.map(s => s.prim)).toEqual(['segment', 'segment', 'segment'])
    expect(b.load).not.toBe(a.load)
    expect(R.rules.must('ld.settle').evaluate(b.features, CTX)).toEqual([])
  })
})

const add = (d: SigilDoc, prim: string, p: Params) => addShape(d, prim, p).doc
const poly = (d: SigilDoc, prim: string, R: number, cx = 0, cy = 0, rot = Math.PI / 2) => add(d, prim, { cx, cy, R, rot })
const circ = (d: SigilDoc, r: number, cx = 0, cy = 0) => add(d, 'circle', { cx, cy, r })
const game = new Game(newState())
game.state.ward = 6
game.state.research = R.research.all().map(r => r.id)
for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
game.invalidate()
const child = Number(game.createDesign('parity child', circ(poly(emptyDoc(), 'tri', .35), .175)).slice(1))
const sub = (d: SigilDoc, cy = 0, r = .2) => add(d, 'sub', { did: child, cx: 0, cy, r, rot: 0 })
function amplifierWheel(orbit: number, radius: number, phase = 0, outlets = false, base = emptyDoc()): SigilDoc {
  let doc = base
  for (let i = 0; i < 6; i++) {
    const a = phase + i * Math.PI / 3
    doc = circ(doc, radius, orbit * Math.cos(a), orbit * Math.sin(a))
    if (outlets) doc = add(doc, 'ray', { x: (orbit + radius) * Math.cos(a), y: (orbit + radius) * Math.sin(a), a })
  }
  return doc
}
const specimens: [string, SigilDoc][] = R.named.all().map(n => [n.id, n.sample!()])
specimens.push(
  ['amplifier-petals', amplifierWheel(.52, .38)],
  ['amplifier-alignment', amplifierWheel(.66, .231, Math.PI / 6, false, amplifierWheel(.28, .098))],
  ['amplifier-outlets', amplifierWheel(.55, .275, 0, true)],
  ['threefold',postElementDoc('fireEarthWater')],
  ['circle-chain', poly(circ(poly(emptyDoc(), 'tri', .5), .5), 'hex', .5 / Math.cos(Math.PI / 6), 0, 0, 0)],
  ['echo', circ(circ(circ(poly(emptyDoc(), 'tri', .35), .4), .6), .8)],
  ['vesica-fusion', poly(poly(circ(circ(emptyDoc(), .5, -.25), .5, .25), 'tri', .18, -.45), 'square', .18, .45)],
  ['vesica', poly(circ(circ(emptyDoc(), .5, -.25), .5, .25), 'tri', .12)],
  ['streamline', add(add(poly(emptyDoc(), 'tri', .2), 'arc', { x1: -.5, y1: 0, x2: .5, y2: 0, h: .5 }), 'arc', { x1: .5, y1: 0, x2: -.5, y2: 0, h: .5 })],
  ['nested-frame', sub(poly(emptyDoc(), 'tri', .8))],
  ['bindu', sub(R.named.must('named.yantra').sample!(), .06, .12)],
  ['rays', add(poly(emptyDoc(), 'tri', .4), 'ray', { x: 0, y: 0, a: .2 })],
)
const round = (x: number) => Number(x.toPrecision(10))
const coord = (x: number) => Math.round(x * 1e8) / 1e8 || 0
function hitSummary(hits: RuleHit[], id: string) {
  return hits.map(h => ({ core: h.core, mul: h.mul === undefined ? undefined : round(h.mul), count: h.count,
    // A symmetric drawing may have several equally valid mirror axes.
    value: h.value === undefined || id === 'gl.mirror' ? undefined : round(h.value), ampMul: h.ampMul, tMul: h.tMul,
    ampWeightShare: h.ampWeightShare === undefined ? undefined : round(h.ampWeightShare),
    ampThroughputShare: h.ampThroughputShare === undefined ? undefined : round(h.ampThroughputShare),
    produce: h.produce && Object.fromEntries(Object.entries(h.produce).map(([e, v]) => [e, round(v!)])),
    points: h.points?.map(p => [coord(p.x), coord(p.y)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
}

/** Predicate parity with identical already licensed cores. The full analysis is
 * also exercised above; this isolates geometry from different production licences. */
function licensedView(changed: Features, original: Features): Features {
  const index = boundaryIndex(changed)
  const copy = (k: Features['cores'][number]) => {
    const e = index.outlines.find(e => k.edges.length && sameContour(contour(e.geom.curves), contour(k.edges.map(([a, b]) => ({ t: 'seg', a, b }))), 1e-6))
    const ref = k.kind === 'sub' && changed.active.find(s => s.prim === 'sub' &&
      Math.hypot(s.geom.center!.x - k.center.x, s.geom.center!.y - k.center.y) < 1e-6)
    return { ...k, geometryId: e?.id, shapeIds: e?.sourceIds ?? (ref ? [ref.id] : k.shapeIds) }
  }
  return { ...changed, cores: original.cores.map(copy), subCores: original.subCores.map(copy), applied: new Set() }
}
function predicates(f: Features, ctx: AnalyzeContext) {
  return withBoundaries(f, () => {
    const result = new Map<string, ReturnType<typeof hitSummary>>(), values = new Map([...f.cores, ...f.subCores].map(k => [k.id, k.base]))
    for (const r of sortedRules()) {
      if (!['structure', 'global', 'derive'].includes(r.phase)) continue
      const hits = r.phase === 'derive' ? r.derive?.(f, ctx, values) ?? [] : r.evaluate(f, ctx)
      if (hits.length) f.applied.add(r.id)
      result.set(r.id, hitSummary(hits, r.id))
      for (const h of hits) if (h.core && h.mul) values.set(h.core, (values.get(h.core) ?? 0) * h.mul)
    }
    return result
  })
}

describe('every registered geometric relation · equal licensed cores', () => {
  for (const [name, doc] of specimens) for (const variant of variants) {
    it(`${name} · ${variant}`, () => {
      const ctx = { ...game.analysisContext(doc), ...CTX }, base = analyze(doc, ctx), changed = analyze(factor(doc, variant), ctx)
      const a = predicates(licensedView(base.features, base.features), ctx)
      const b = predicates(licensedView(changed.features, base.features), ctx)
      for (const [id, hits] of a) expect(b.get(id), `${name} ${variant} ${id}`).toEqual(hits)
    })
  }
  it('has a positive specimen for every structure, global and derive rule', () => {
    const covered = new Set<string>()
    for (const [, d] of specimens) {
      const ctx = { ...game.analysisContext(d), ...CTX }, a = analyze(d, ctx)
      for (const [id, hits] of predicates(licensedView(a.features, a.features), ctx)) if (hits.length) covered.add(id)
    }
    const inkCtx = { ...CTX, ink: { coverage: .1, power: 1, similar: true, opposite: true, geometry: true } }
    for (const d of Object.values(processingExamples())) {
      const a = analyze(d, inkCtx)
      for (const [id, hits] of predicates(a.features, inkCtx)) if (hits.length) covered.add(id)
    }
    expect(R.rules.all().filter(r => !r.id.startsWith('paint.')&&['structure', 'global', 'derive'].includes(r.phase) && !covered.has(r.id)).map(r => r.id)).toEqual([])
  })
  it('exercises every core generator and the anchoring rule with actual unlocked specimens', () => {
    const covered = new Set<string>()
    for (const [, d] of specimens) {
      const ctx = { ...game.analysisContext(d), ...CTX }, a = analyze(d, ctx)
      withBoundaries(a.features, () => {
        for (const r of R.rules.all().filter(r => r.phase === 'core' || r.id === 'ld.anchor'))
          if (r.evaluate(a.features, ctx).length) covered.add(r.id)
      })
    }
    expect(R.rules.all().filter(r => (r.phase === 'core' || r.id === 'ld.anchor') && !covered.has(r.id)).map(r => r.id)).toEqual([])
  })
})
