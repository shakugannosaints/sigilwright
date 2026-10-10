import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { gaussOf } from '../src/content/named/gauss'
import { buildFeatures } from '../src/core/sigil/features'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { runCommand } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { add, lerp, polar, sub, type V2 } from '../src/core/math/vec'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { visibleNamed } from '../src/core/sigil/named-visibility'
import { findResonance } from '../src/core/sigil/resonance'

const ctx = defaultContext({ wardTier: 6, precision: 0.005, capacity: 2000 })
const vertices = (n = 17, radius = 0.55, center = { x: 0.13, y: -0.08 }) =>
  Array.from({ length: n }, (_, i) => add(center, polar(radius, 0.23 + 2 * Math.PI * i / n)))
const line = (doc: SigilDoc, a: V2, b: V2) => addShape(doc, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
const outline = (vs: V2[]) => vs.reduce((doc, a, i) => line(doc, a, vs[(i + 1) % vs.length]), emptyDoc())
const hit = (doc: SigilDoc) => gaussOf(buildFeatures(doc, ctx))

describe('高斯：按实际直边识别正十七边形', () => {
  it('has no card, catalogue count or resonance hint before its first completion', () => {
    const def = R.named.must('named.gauss'), doc = def.sample!(), a = analyze(doc, ctx)
    const ordinary = R.named.all().filter(n => !n.hidden)
    expect(visibleNamed({})).toEqual(ordinary)
    expect(visibleNamed({ [def.id]: 123 })).toHaveLength(ordinary.length + 1)
    expect(visibleNamed({ [def.id]: 123 })).toContain(def)
    expect(findResonance(doc, ctx, { ...a, named: [] }, { max: 100 }).some(h => h.id === def.id)).toBe(false)
  })
  it('recognises its atlas sample and the two-command construction', () => {
    const def = R.named.must('named.gauss')
    expect(analyze(def.sample!(), ctx).named.map(n => n.id)).toContain(def.id)
    let doc = emptyDoc(), selection: string[] = []
    for (const cmd of ['line x1=0.7 y1=0 x2=0.7*cos(360/17) y2=0.7*sin(360/17)', 'rotate n=17']) {
      const r = runCommand(cmd, { doc, selection, unlocked: () => true, num: tryEvaluate })
      expect(r.ok).toBe(true)
      doc = r.doc!; selection = r.select!
    }
    expect(hit(doc)).toHaveLength(17)
  })

  it('accepts translated/rotated/scaled outlines and reversed edges', () => {
    for (const radius of [0.08, 0.55]) {
      const vs = vertices(17, radius)
      const doc = vs.reduce((d, a, i) => line(d, vs[(i + 1) % 17], a), emptyDoc())
      expect(hit(doc)).toHaveLength(17)
    }
  })

  it('accepts a mixture of segments and square/triangle/hexagon/star edges with extra strokes', () => {
    const vs = vertices()
    let doc = emptyDoc()
    for (let i = 0; i < 17; i++) {
      const a = vs[i], b = vs[(i + 1) % 17]
      if (i % 5 === 0) { doc = line(doc, a, b); continue }
      const prim = ['tri', 'square', 'hex', 'star'][i % 4]
      const n = prim === 'tri' ? 3 : prim === 'square' ? 4 : prim === 'hex' ? 6 : 5
      const step = prim === 'star' ? 2 : 1
      const delta = Math.PI * step / n
      const v = sub(b, a), length = Math.hypot(v.x, v.y)
      const mid = lerp(a, b, 0.5), apothem = length / (2 * Math.tan(delta))
      const c = { x: mid.x - v.y / length * apothem, y: mid.y + v.x / length * apothem }
      doc = addShape(doc, prim, { cx: c.x, cy: c.y, R: length / (2 * Math.sin(delta)), rot: Math.atan2(a.y - c.y, a.x - c.x), ...(prim === 'star' ? { n, k: step } : {}) }).doc
    }
    expect(hit(doc)).toHaveLength(17)
    expect(analyze(doc, ctx).named.map(n => n.id)).toContain('named.gauss')
  })

  it('accepts sides covered by multiple overlapping pieces', () => {
    const vs = vertices()
    const doc = vs.reduce((d, a, i) => {
      const b = vs[(i + 1) % 17]
      return line(line(d, a, lerp(a, b, 0.6)), lerp(a, b, 0.4), b)
    }, emptyDoc())
    expect(hit(doc)).toHaveLength(34)
  })

  it('accepts intersections inside longer edges and ray edges', () => {
    const vs = vertices()
    const extended = vs.reduce((d, a, i) => line(d, lerp(a, vs[(i + 1) % 17], -0.25), lerp(a, vs[(i + 1) % 17], 1.25)), emptyDoc())
    expect(hit(extended)).toHaveLength(17)
    const rays = vs.reduce((d, a, i) => {
      const v = sub(vs[(i + 1) % 17], a)
      return addShape(d, 'ray', { x: a.x, y: a.y, a: Math.atan2(v.y, v.x) }).doc
    }, emptyDoc())
    expect(hit(rays)).toHaveLength(17)
  })

  it('rejects missing edges, gaps, wrong side counts, irregular outlines and vertex-only circles', () => {
    const doc = outline(vertices())
    expect(hit({ ...doc, shapes: doc.shapes.slice(1) })).toBeNull()
    for (const n of [16, 18]) expect(hit(outline(vertices(n)))).toBeNull()
    const vs = vertices(); vs[3] = add(vs[3], { x: 0.02, y: -0.03 })
    expect(hit(outline(vs))).toBeNull()
    const regular = vertices()
    const gapped = regular.reduce((d, a, i) => {
      const b = regular[(i + 1) % 17]
      return line(line(d, a, lerp(a, b, 0.45)), lerp(a, b, 0.55), b)
    }, emptyDoc())
    expect(hit(gapped)).toBeNull()
    const circles = regular.reduce((d, c) => addShape(d, 'circle', { cx: c.x, cy: c.y, r: 0.01 }).doc, emptyDoc())
    expect(hit(circles)).toBeNull()
    expect(hit(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.7 }).doc)).toBeNull()
  })

  it('excludes guides, outside shapes and sampled curved paths', () => {
    const doc = outline(vertices())
    doc.shapes[0].guide = true
    expect(hit(doc)).toBeNull()
    expect(hit(outline(vertices(17, 1.2)))).toBeNull()
    const f = buildFeatures(outline(vertices()), ctx)
    for (const s of f.active) s.geom.curve = { n: 17 } as NonNullable<typeof s.geom.curve>
    expect(gaussOf(f)).toBeNull()
  })

  it('records discovery without granting modifiers or a curio reward', () => {
    const def = R.named.must('named.gauss')
    expect(def.bonus).toEqual([])
    expect(def.minor).toBeUndefined()
    const game = new Game(newState())
    game.state.research.push('r.segment'); game.invalidate()
    const before = game.stats.modifiers()
    const analysis = analyze(def.sample!(), ctx)
    game.notice({ ...analysis, unknown: [], pending: [] })
    expect(game.namedDiscovered(def.id)).toBe(true)
    expect(game.namedCollected(def.id)).toBe(false)
    expect(game.stats.modifiers()).toEqual(before)
  })
})
