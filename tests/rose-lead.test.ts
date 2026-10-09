import { describe, expect, it } from 'vitest'
import '../src/content'
import { rose, petalOf, ROSE_PETALS } from '../src/content/primitives/curves'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, applyConstruct } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { findInterstices } from '../src/content/rules/chapter2'

describe('rose geometry agrees with petal rules', () => {
  it.each([2, 3, 6])('keeps %i overlapping roses out of straight-edge derived cores', count => {
    let doc = emptyDoc()
    for (let i = 0; i < count; i++) doc = addShape(doc, 'rose', { cx: i * 0.01, cy: i * 0.005, R: 0.65 - i * 0.02, rot: i * 0.05, n: 12 }).doc
    const a = analyze(doc, defaultContext({ wardTier: 4, capacity: 100, precision: 0.001 }))
    expect(a.features.points.length).toBeGreaterThan(0)
    expect(a.cores.filter(c => c.core.kind === 'derived')).toHaveLength(0)
    // The straight-edge search must return before scanning sampled curve junctions.
    Object.defineProperty(a.features, 'points', { get: () => { throw new Error('curve-only graph scanned') } })
    expect(findInterstices(a.features, [3, 4, 6])).toEqual([])
  })

  it('preserves hexagram derived cores when many roses add unrelated curve junctions', () => {
    let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.8, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: 0.8, rot: -Math.PI / 2 }).doc
    const ctx = defaultContext({ wardTier: 4, capacity: 400, precision: 0.03 })
    const before = analyze(doc, ctx)
    for (let i = 0; i < 3; i++) doc = addShape(doc, 'rose', { cx: 0, cy: 0, R: 0.85 - i * 0.025, rot: i * 0.15, n: 12 }).doc
    const after = analyze(doc, ctx)
    const signature = (a: ReturnType<typeof analyze>) => a.cores.filter(c => c.core.kind === 'derived').map(c => ({ element: c.core.element, center: c.core.center, radius: c.core.circumR })).sort((a,b) => a.center.x - b.center.x || a.center.y - b.center.y)
    expect(signature(after)).toEqual(signature(before))
    expect(after.cores.filter(c => c.core.kind === 'derived')).toHaveLength(7)
  })

  it.each(ROSE_PETALS)('draws all %i petals at the declared snap tips', n => {
    const g = rose.geom({ cx: 0.13, cy: -0.2, R: 0.7, rot: 0.37, n })
    const cur = g.curve!
    const radii = cur.path.map(p => Math.hypot(p.x - cur.c.x, p.y - cur.c.y))
    const tips = cur.path.filter((_, i) => i > 0 && i < radii.length - 1 && radii[i] > radii[i - 1] + 1e-8 && radii[i] > radii[i + 1] + 1e-8)
    expect(tips).toHaveLength(n)
    for (let i = 0; i < n; i++) {
      expect(tips[i].x).toBeCloseTo(g.vertices[i].x, 10)
      expect(tips[i].y).toBeCloseTo(g.vertices[i].y, 10)
      const inside = { x: cur.c.x + (tips[i].x - cur.c.x) * 0.7, y: cur.c.y + (tips[i].y - cur.c.y) * 0.7 }
      expect(petalOf(inside, cur)).toBe(i)
    }
    expect(cur.path[0]).toEqual(cur.path[cur.path.length - 1])
    expect(g.curves.every(c => c.t !== 'seg' || Math.hypot(c.a.x - c.b.x, c.a.y - c.b.y) > 1e-10)).toBe(true)
  })

  it.each([6, 10])('matches the actual %i-petal outline on both sides of every petal', n => {
    const cur = rose.geom({ cx: 0, cy: 0, R: 0.9, rot: 0, n }).curve!
    cur.path.forEach((p, index) => {
      const radius = Math.hypot(p.x, p.y)
      if (radius < 1e-6) return
      const inside = { x: p.x * 0.98, y: p.y * 0.98 }
      const outside = { x: p.x * 1.02, y: p.y * 1.02 }
      expect(petalOf(inside, cur), `inside ${index}`).toBeGreaterThanOrEqual(0)
      expect(petalOf(outside, cur), `outside ${index}`).toBe(-1)
    })
  })

  it.each([6, 10])('recognizes a full bloom with a core in each of %i visible petals', n => {
    let doc = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.9, rot: 0, n }).doc
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n
      doc = addShape(doc, 'tri', { cx: 0.5 * Math.cos(a), cy: 0.5 * Math.sin(a), R: 0.04, rot: a }).doc
    }
    const a = analyze(doc, defaultContext({ wardTier: 4, capacity: 400, precision: 0.01, symCap: 30 }))
    const l = a.lines.find(l => l.rule === 'st.petal')!
    expect(l.count).toBe(n)
    expect(a.cores).toHaveLength(n)
    expect(a.cores.every(c => c.muls.some(m => m.rule === 'st.petal'))).toBe(true)
  })
})

describe('lead multipliers use the correct economic channel', () => {
  const ctx = defaultContext({ capacity: 400, precision: 0.01, tune: (k, fallback) => k === 'gl.lead.gen' ? 0.13 : fallback })
  it.each([8, 16, 32, 60])('counts all %i rotation copies starting on the ward boundary', n => {
    const source = addShape(emptyDoc(), 'ray', { x: 1, y: 0, a: 0 })
    const doc = applyConstruct(source.doc, source.id, 'rotate', { n }).doc
    expect(doc.shapes.some(s => Math.hypot(s.p.x, s.p.y) > 1)).toBe(true)
    const amp = analyze(doc, ctx)
    expect(amp.leads).toBe(n)
    expect(amp.T).toBeCloseTo(2 * (1 + n * 0.5))
    const gen = analyze(addShape(doc, 'tri', { cx: 0, cy: 0, R: 0.2, rot: 0 }).doc, ctx)
    expect(gen.leads).toBe(n)
    expect(gen.lines.find(l => l.rule === 'gl.lead')!.mul).toBeCloseTo(1 + n * 0.13)
  })

  it('excludes genuinely outside origins even when the ray remains active', () => {
    const doc = addShape(emptyDoc(), 'ray', { x: 1.000001, y: 0, a: Math.PI }).doc
    const a = analyze(doc, ctx)
    expect(a.features.active).toHaveLength(1)
    expect(a.leads).toBe(0)
  })

  it.each([12, 24])('keeps production and throughput separate for %i leads', n => {
    let doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.7 }).doc
    for (let i = 0; i < n; i++) doc = addShape(doc, 'ray', { x: 0, y: 0, a: 2 * Math.PI * i / n }).doc
    const amp = analyze(doc, ctx)
    const l = amp.lines.find(l => l.rule === 'gl.lead')!
    expect(amp.kind).toBe('amplifier')
    expect(l.mul).toBeCloseTo(1 + n * 0.13)
    expect(l.ampMul).toBe(1)
    expect(l.tMul).toBe(1 + n * 0.5)
    expect(amp.T).toBe(2 * l.tMul!)
    const without = analyze(doc, { ...ctx, ruleState: id => id === 'gl.lead' ? 'unknown' : 'mastered' })
    expect(amp.m).toBeCloseTo(without.m)
    const gen = analyze(addShape(doc, 'tri', { cx: 0, cy: 0, R: 0.2, rot: 0 }).doc, ctx)
    expect(gen.kind).toBe('generator')
    expect(gen.lines.find(l => l.rule === 'gl.lead')!.mul).toBe(l.mul)
    expect(gen.T).toBe(0)
  })
})
