import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { rotationalOrder, mirrorAxis } from '../src/core/sigil/symmetry'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { PHI, arcInfo, petalOf } from '../src/content/primitives/curves'

const P = Math.PI
const T4 = defaultContext({ wardTier: 4, capacity: 400, precision: 0.01, symCap: 30 })
const T3 = defaultContext({ wardTier: 3, capacity: 400, precision: 0.02, symCap: 30 })
const line = (a: ReturnType<typeof analyze>, id: string) => a.lines.find(l => l.rule === id)
const poly = (d: SigilDoc, prim: string, cx: number, cy: number, R_: number, rot = P / 2, extra: Record<string, number> = {}) =>
  addShape(d, prim, { cx, cy, R: R_, rot, ...extra }).doc
const arc = (d: SigilDoc, x1: number, y1: number, x2: number, y2: number, h: number) => addShape(d, 'arc', { x1, y1, x2, y2, h }).doc

describe('chapter IV curves', () => {
  it('arc geometry: sagitta, endpoints and travel directions', () => {
    const A = arcInfo({ x1: -0.5, y1: 0, x2: 0.5, y2: 0, h: 0.5 })
    expect(A.r).toBeCloseTo(0.5, 6)
    expect(A.c.x).toBeCloseTo(0, 6)
    expect(A.c.y).toBeCloseTo(0, 6)
    // Upper semicircle from left to right runs clockwise: it leaves heading up and arrives heading down.
    expect(A.t0.y).toBeCloseTo(1, 6)
    expect(A.t1.y).toBeCloseTo(-1, 6)
    expect(A.path.every(p => p.y >= -1e-9)).toBe(true)
  })

  it('streamline: a smooth closed loop of arcs outranks a cornered lens', () => {
    const tri = (d: SigilDoc) => poly(d, 'tri', 0, 0, 0.2)
    // Two semicircles: both seams tangent.
    const round = arc(arc(tri(emptyDoc()), -0.5, 0, 0.5, 0, 0.5), 0.5, 0, -0.5, 0, 0.5)
    // A lens: two shallow arcs meeting at corners.
    const lens = arc(arc(tri(emptyDoc()), 0, -0.5, 0, 0.5, 0.35), 0, 0.5, 0, -0.5, 0.35)
    const a = analyze(round, T4), b = analyze(lens, T4)
    expect(line(a, 'st.stream')).toBeTruthy()
    expect(line(b, 'st.stream')).toBeTruthy()
    expect(a.total).toBeGreaterThan(b.total * 1.4)
    // Ward tier III: curves draw, but the rule waits for tier IV.
    expect(line(analyze(round, T3), 'st.stream')).toBeFalsy()
    // An open chain of arcs encloses nothing.
    expect(line(analyze(arc(tri(emptyDoc()), -0.5, 0, 0.5, 0, 0.5), T4), 'st.stream')).toBeFalsy()
  })

  it('constant width: three arcs around a triangle form a Reuleaux triangle', () => {
    let d = poly(emptyDoc(), 'tri', 0, 0, 0.45)
    const vs = [0, 1, 2].map(i => ({ x: 0.45 * Math.cos(P / 2 + (i * 2 * P) / 3), y: 0.45 * Math.sin(P / 2 + (i * 2 * P) / 3) }))
    const s = 0.45 * Math.sqrt(3)
    const sag = s * (1 - Math.cos(P / 6))
    for (let i = 0; i < 3; i++) {
      const v = vs[i], p = vs[(i + 1) % 3], q = vs[(i + 2) % 3]
      const u = { x: q.x - p.x, y: q.y - p.y }
      const n = { x: -u.y, y: u.x }
      const m = { x: (p.x + q.x) / 2 - v.x, y: (p.y + q.y) / 2 - v.y }
      d = arc(d, p.x, p.y, q.x, q.y, n.x * m.x + n.y * m.y > 0 ? sag : -sag)
    }
    const a = analyze(d, T4)
    expect(line(a, 'st.width')).toBeTruthy()
    expect(a.named.map(n => n.id)).toContain('named.reuleaux')
    // The three arcs also close a loop around the triangle (cornered seams).
    expect(line(a, 'st.stream')).toBeTruthy()
    expect(rotationalOrder(d.shapes, 12)).toBe(3)
  })

  it('petal chambers: one core per petal, full bloom, trefoil', () => {
    const rose = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.9, rot: P / 2, n: 3 }).doc
    const r = R.primitives.must('rose').geom(rose.shapes[0].p).curve!
    expect(petalOf({ x: 0, y: 0.5 }, r)).toBe(0)
    expect(petalOf({ x: 0, y: -0.5 }, r)).toBe(-1)
    let d = rose
    for (let i = 0; i < 3; i++) {
      const a = P / 2 + (i * 2 * P) / 3
      d = poly(d, 'tri', 0.55 * Math.cos(a), 0.55 * Math.sin(a), 0.08, a)
    }
    const full = analyze(d, T4)
    expect(line(full, 'st.petal')).toBeTruthy()
    expect(full.named.map(n => n.id)).toContain('named.trefoil')
    // Two petals filled: chambers without the full bloom.
    const two = { ...d, shapes: d.shapes.slice(0, 3) }
    const a2 = analyze(two, T4)
    expect(line(a2, 'st.petal')).toBeTruthy()
    expect(a2.named.map(n => n.id)).not.toContain('named.trefoil')
    expect(full.total / 3).toBeGreaterThan(a2.total / 2)
  })

  it('cusp lock: a deltoid locking a triangle`s vertices', () => {
    const base = poly(emptyDoc(), 'tri', 0, 0, 0.6)
    const locked = addShape(base, 'cycloid', { cx: 0, cy: 0, R: 0.6, rot: P / 2, n: 3 }).doc
    const off = addShape(base, 'cycloid', { cx: 0, cy: 0, R: 0.6, rot: P / 2 + P / 3, n: 3 }).doc
    const a = analyze(locked, T4)
    expect(line(a, 'st.lock')).toBeTruthy()
    expect(line(analyze(off, T4), 'st.lock')).toBeFalsy()
    expect(a.total).toBeGreaterThan(analyze(off, T4).total)
  })

  it('golden growth: five shrinking triangles along a golden spiral', () => {
    const q = 8, Rs = 0.8, rot = 0
    let d = addShape(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: Rs, rot, q, w: 1 }).doc
    for (let j = 0; j < 5; j++) {
      const th = (q * P) / 2 - (j * P) / 2
      const rho = Rs * PHI ** -j
      d = poly(d, 'tri', rho * Math.cos(rot + th), rho * Math.sin(rot + th), 0.1 * PHI ** -j)
    }
    const a = analyze(d, T4)
    const g = line(a, 'st.growth')
    expect(g).toBeTruthy()
    expect(a.named.map(n => n.id)).toContain('named.sequence')
    // Break the ratio of the third member: the chain stops at two.
    const broken = { ...d, shapes: d.shapes.map((s, i) => (i === 3 ? { ...s, p: { ...s.p, R: s.p.R * 1.3 } } : s)) }
    expect(analyze(broken, T4).named.map(n => n.id)).not.toContain('named.sequence')
  })

  it('curves keep symmetry and mirror tests exact', () => {
    const rose = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.9, rot: P / 2, n: 6 }).doc
    expect(rotationalOrder(rose.shapes, 12)).toBe(6)
    const sp = addShape(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: 0.8, rot: 0, q: 6, w: 1 }).doc
    expect(rotationalOrder(sp.shapes, 12)).toBe(1)
    expect(mirrorAxis(sp.shapes)).toBeUndefined()
    const cy = addShape(emptyDoc(), 'cycloid', { cx: 0, cy: 0, R: 0.9, rot: P / 2, n: 4 }).doc
    expect(rotationalOrder(cy.shapes, 12)).toBe(4)
    expect(mirrorAxis(cy.shapes)).toBeDefined()
  })
})
