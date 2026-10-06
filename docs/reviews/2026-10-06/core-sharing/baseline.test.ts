import { describe, expect, it } from 'vitest'
import '../../../../src/content'
import { R } from '../../../../src/core/registry'
import { analyze, defaultContext } from '../../../../src/core/sigil/analyze'
import { buildFeatures } from '../../../../src/core/sigil/features'
import { addShape } from '../../../../src/core/sigil/ops'
import { emptyDoc, type Features, type Params, type SigilDoc } from '../../../../src/core/sigil/types'
import { PHI } from '../../../../src/content/primitives/curves'
import { corePolygonFacts } from '../../../../src/core/geometry/facts'

const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .005,
  ruleState: id => id === 'core.interstice' ? 'unknown' : 'mastered' })
const add = (d: SigilDoc, prim: string, p: Params) => addShape(d, prim, p).doc
const poly = (d: SigilDoc, prim: string, x: number, y: number, radius: number, rot = Math.PI / 2) =>
  add(d, prim, { cx: x, cy: y, R: radius, rot })
const circle = (d: SigilDoc, x: number, y: number, r: number) => add(d, 'circle', { cx: x, cy: y, r })
const evalRule = (id: string, f: Features) => R.rules.must(id).evaluate(f, ctx)
const facts = (d: SigilDoc) => analyze(d, ctx).features

// Baseline diagnostics: these assertions record existing restrictions and bugs.
// They are excluded from normal regression tests and are not the desired specification.
describe('core sharing audit baseline', () => {
  it('shares one circumcircle between two polygon cores', () => {
    const d = circle(poly(poly(emptyDoc(), 'tri', 0, 0, .3), 'square', 0, 0, .3), 0, 0, .3)
    const f = facts(d), hits = evalRule('st.circum', f)
    expect(f.cores).toHaveLength(2)
    expect(hits).toHaveLength(2)
    expect(hits.every(h => h.highlight.includes(d.shapes[2].id))).toBe(true)
  })

  it('shares one incircle between two differently sized cores', () => {
    let d = poly(emptyDoc(), 'tri', 0, 0, .2)
    d = poly(d, 'square', 0, 0, .1 / Math.cos(Math.PI / 4))
    d = circle(d, 0, 0, .1)
    const hits = evalRule('st.incircle', facts(d))
    expect(hits).toHaveLength(2)
    expect(hits.every(h => h.highlight.includes(d.shapes[2].id))).toBe(true)
  })

  it('shares one star between multiple enclosed cores', () => {
    let d = add(emptyDoc(), 'star', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2, n: 5, k: 2 })
    d = poly(d, 'tri', -.035, 0, .04)
    d = poly(d, 'square', .04, 0, .04)
    const hits = evalRule('st.starglow', facts(d))
    expect(hits).toHaveLength(2)
    expect(hits.every(h => h.highlight.includes(d.shapes[0].id))).toBe(true)
  })

  it('shares one vesica between two enclosed cores', () => {
    let d = circle(circle(emptyDoc(), -.2, 0, .4), .2, 0, .4)
    d = poly(d, 'tri', -.04, 0, .04)
    d = poly(d, 'square', .04, 0, .04)
    const hits = evalRule('st.vesica', facts(d))
    expect(hits).toHaveLength(2)
    expect(hits.every(h => d.shapes.slice(0, 2).every(s => h.highlight.includes(s.id)))).toBe(true)
  })

  it('shares a smooth arc loop bonus between two cores', () => {
    let d = poly(poly(emptyDoc(), 'tri', -.1, 0, .07), 'square', .1, 0, .07)
    d = add(d, 'arc', { x1: -.5, y1: 0, x2: .5, y2: 0, h: .5 })
    d = add(d, 'arc', { x1: .5, y1: 0, x2: -.5, y2: 0, h: .5 })
    const one = evalRule('st.stream', facts({ ...d, shapes: d.shapes.filter(s => s.id !== d.shapes[1].id) }))
    const two = evalRule('st.stream', facts(d))
    expect(one).toHaveLength(1)
    expect(two).toHaveLength(2)
    expect(two.every(h => d.shapes.slice(2).every(s => h.highlight.includes(s.id)))).toBe(true)
    expect(two[0].mul! - 1).toBeCloseTo((one[0].mul! - 1) / 2)
  })

  it('requires geometric single occupancy for chamber', () => {
    let d = circle(poly(emptyDoc(), 'tri', -.1, 0, .07), 0, 0, .5)
    expect(evalRule('st.chamber', facts(d))).toHaveLength(1)
    d = poly(d, 'square', .1, 0, .07)
    expect(evalRule('st.chamber', facts(d))).toHaveLength(0)
  })

  it('enforces petal occupancy and its explicit capacity upgrade', () => {
    let d = add(emptyDoc(), 'rose', { cx: 0, cy: 0, R: .8, rot: Math.PI / 2, n: 3 })
    d = poly(d, 'tri', 0, .45, .04)
    expect(evalRule('st.petal', facts(d))).toHaveLength(1)
    d = poly(d, 'square', 0, .6, .04)
    const f = facts(d)
    expect(evalRule('st.petal', f)).toHaveLength(0)
    expect(R.rules.must('st.petal').evaluate(f, { ...ctx, tune: (id, v) => id === 'rw.petal' ? 1 : v })).toHaveLength(2)
  })

  it('confluence changes fused element and value when only circle order changes', () => {
    let d = circle(circle(circle(emptyDoc(), -.2, 0, .4), .2, 0, .4), -.2, .4, .4)
    d = poly(d, 'tri', -.35, -.15, .03)
    d = poly(d, 'hex', .35, 0, .03)
    d = poly(d, 'square', -.2, .6, .03)
    const f = facts(d)
    expect(f.cores).toHaveLength(3)
    const values = new Map(f.cores.map(k => [k.id, k.element === 'fire' ? 1 : k.element === 'water' ? 4 : 9]))
    const derive = R.rules.must('dv.confluence').derive!
    const a = derive(f, ctx, values)
    const swapped = { ...f, circles: [f.circles[0], f.circles[1], f.circles[3], f.circles[2]] }
    const b = derive(swapped, ctx, values)
    expect(a).toHaveLength(1)
    expect(b).toHaveLength(1)
    expect(a[0].produce?.steam).toBeGreaterThan(0)
    expect(b[0].produce?.magma).toBeGreaterThan(0)
    expect(b[0].value! / a[0].value!).toBeCloseTo(1.5)
    const fullA = analyze(d, ctx)
    const fullB = analyze({ ...d, shapes: [d.shapes[0], d.shapes[2], d.shapes[1], ...d.shapes.slice(3)] }, ctx)
    expect(fullA.output.steam).toBeGreaterThan(0)
    expect(fullA.output.magma).toBe(0)
    expect(fullB.output.steam).toBe(0)
    expect(fullB.output.magma).toBeGreaterThan(0)
    for (const e of ['fire', 'water', 'earth'] as const) expect(fullA.output[e]).toBe(fullB.output[e])
    console.log('CONFLUENCE', JSON.stringify({ A: a[0].produce, B: b[0].produce,
      fullA: fullA.output, fullB: fullB.output }))
  })

  it('golden growth chooses only one of two equivalent members, depending on core order', () => {
    let d = add(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: .8, rot: 0, q: 8, w: 1 })
    for (let j = 0; j < 5; j++) {
      const theta = (8 - j) * Math.PI / 2, radius = .8 * PHI ** -j
      d = poly(d, 'tri', radius * Math.cos(theta), radius * Math.sin(theta), .06 * PHI ** -j)
      if (j === 2) {
        const x = radius * Math.cos(theta), y = radius * Math.sin(theta), r = .06 * PHI ** -j
        d = poly(d, 'tri', x, y, r, Math.PI / 2 + .55)
      }
    }
    const f = facts(d)
    expect(f.cores).toHaveLength(6)
    expect(corePolygonFacts(f.cores[2], f.tol)!.circum!.r).toBe(corePolygonFacts(f.cores[3], f.tol)!.circum!.r)
    const A = evalRule('st.growth', f).map(h => h.core).sort()
    const B = evalRule('st.growth', { ...f, cores: [...f.cores].reverse() }).map(h => h.core).sort()
    expect(A).toHaveLength(5)
    expect(B).toHaveLength(5)
    expect(A).not.toEqual(B)
    const awarded = (a: ReturnType<typeof analyze>) => a.cores.filter(c => c.muls.some(m => m.rule === 'st.growth')).map(c => c.core.id).sort()
    expect(awarded(analyze(d, ctx))).toEqual(A)
    expect(awarded(analyze({ ...d, shapes: [...d.shapes].reverse() }, ctx))).toEqual(B)
    console.log('GROWTH', JSON.stringify({ A, B }))
  })

  it('spokes greedily occupies segments; the tested independent hubs retain distinct IDs', () => {
    let d = emptyDoc()
    const n = 5, step = .15
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        if (x + dx >= n || y + dy < 0 || y + dy >= n) continue
        d = add(d, 'segment', { x1: (x - 2) * step, y1: (y - 2) * step, x2: (x + dx - 2) * step, y2: (y + dy - 2) * step })
      }
    }
    const first = d.shapes.find(s => s.p.x1 === 0 && s.p.y1 === 0)!
    const centered = { ...d, shapes: [first, ...d.shapes.filter(s => s !== first)] }
    const f = buildFeatures(d, ctx), g = buildFeatures(centered, ctx)
    const a = evalRule('core.spokes', f), b = evalRule('core.spokes', g)
    const independent = []
    for (let x = 1; x < 4; x++) for (let y = 1; y < 4; y++) {
      const hub = { x: (x - 2) * step, y: (y - 2) * step }
      const local = { ...g, active: g.active.filter(s => s.geom.vertices.some(v => Math.hypot(v.x - hub.x, v.y - hub.y) < 1e-8)) }
      const cores = evalRule('core.spokes', local).map(h => h.newCore!)
      expect(cores).toHaveLength(1)
      expect(cores[0].sides).toBe(8)
      independent.push(...cores)
    }
    expect(a).toHaveLength(4)
    expect(b).toHaveLength(1)
    expect(independent).toHaveLength(9)
    const uniqueIds = new Set(independent.map(k => k.id)).size
    expect(uniqueIds).toBe(9)
    console.log('SPOKES', JSON.stringify({ segments: f.active.length, A: a.length, B: b.length,
      independent: independent.length, uniqueIds, duplicateIds: independent.map(k => k.id).filter((id, i, ids) => ids.indexOf(id) !== i) }))
  })
})
