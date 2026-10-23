import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize } from '../src/core/save/save'
import { analyzeLey, lineCross, type LeyLine, type LeyPoint, type LeyVec } from '../src/core/ley/ley'

const ctx = { tol: 0.02, maxLines: 20, tune: (_k: string, f: number) => f }
const P = (id: string, x: number, y: number, gen = true): LeyPoint => ({ id, x, y, gen })
const through = (id: string, a: LeyVec, b: LeyVec): LeyLine => ({ id, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } })
const run = (pts: LeyPoint[], lines: LeyLine[], c = ctx) => analyzeLey(pts, lines, c, R.leyRules.all(), R.leyNamed.all())
const X = (a: LeyVec, b: LeyVec, c: LeyVec, d: LeyVec) => lineCross(through('', a, b), through('', c, d))!
// Three well-separated collinear arrays: two equal partner shares, then both roots.
const threePointMultiplier = (weight: number) => 1 + 3 * (Math.sqrt(1 + 4 * (Math.sqrt(1 + weight / 2) - 1)) - 1)

/** Pappus: A1..A3 on one line, B1..B3 on another; the three cross points are collinear. */
export function pappus(): { pts: LeyPoint[]; lines: LeyLine[] } {
  const A = [{ x: -0.6, y: -0.45 }, { x: -0.1, y: -0.5 }, { x: 0.5, y: -0.56 }]
  const B = [{ x: -0.5, y: 0.5 }, { x: 0.05, y: 0.45 }, { x: 0.6, y: 0.4 }]
  const C3 = X(A[0], B[1], A[1], B[0]), C2 = X(A[0], B[2], A[2], B[0]), C1 = X(A[1], B[2], A[2], B[1])
  const pts = [...A.map((p, i) => P(`a${i}`, p.x, p.y)), ...B.map((p, i) => P(`b${i}`, p.x, p.y)), P('c1', C1.x, C1.y), P('c2', C2.x, C2.y), P('c3', C3.x, C3.y)]
  const lines = [
    through('A', A[0], A[2]), through('B', B[0], B[2]),
    through('l1', A[0], B[1]), through('l2', A[1], B[0]), through('l3', A[0], B[2]),
    through('l4', A[2], B[0]), through('l5', A[1], B[2]), through('l6', A[2], B[1]),
    through('C', C1, C3),
  ]
  return { pts, lines }
}

describe('ley map geometry', () => {
  it('a line through three nodes is active and multiplies each of them', () => {
    const pts = [P('a', -0.5, 0), P('b', 0, 0), P('c', 0.5, 0), P('d', 0, 0.5)]
    const a = run(pts, [through('l', pts[0], pts[2])])
    expect(a.model.active.length).toBe(1)
    expect(a.mul.a).toBeCloseTo(threePointMultiplier(.4 * 14 / 9), 12)
    expect(a.mul.d).toBe(1)
  })
  it('two nodes make a dormant line; lines past the capacity stay dormant', () => {
    const pts = [P('a', -0.5, 0), P('b', 0.5, 0), P('c', 0, 0.5), P('d', 0.1, 0.5), P('e', 0.2, 0.5)]
    const a = run(pts, [through('l', pts[0], pts[1]), through('m', pts[2], pts[4])], { ...ctx, maxLines: 1 })
    expect(a.model.active.length).toBe(0)
    expect(a.model.lines[1].dormant).toBe(true)
  })
  it('a redrawn line through the same nodes counts once', () => {
    const pts = [P('a', -0.5, 0), P('b', 0, 0), P('c', 0.5, 0)]
    const a = run(pts, [through('l', pts[0], pts[2]), through('m', pts[1], pts[2])])
    expect(a.model.active.length).toBe(1)
  })
  it('spacing in ratio 2 along a line adds the ratio bonus', () => {
    const pts = [P('a', -0.6, 0), P('b', -0.2, 0), P('c', 0.6, 0)]
    const a = run(pts, [through('l', pts[0], pts[2])])
    expect(a.hits.map(h => h.rule)).toContain('ley.ratio')
    expect(a.mul.a).toBeCloseTo(threePointMultiplier(.4 * 14 / 9 + .5 * 8 / 15), 12)
  })
  it('the complete quadrilateral: four lines, six crossing nodes', () => {
    const L = [0, 50, 100, 150].map((degrees, i) => {
      const angle = degrees * Math.PI / 180, p = { x: .2 * Math.cos(angle), y: .2 * Math.sin(angle) }
      return through(`l${i}`, p, { x: p.x - Math.sin(angle), y: p.y + Math.cos(angle) })
    })
    const pts: LeyPoint[] = []
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const c = lineCross(L[i], L[j])!; pts.push(P(`x${i}${j}`, c.x, c.y)) }
    const a = run(pts, L)
    expect(a.model.active.length).toBe(4)
    expect(a.named).toContain('quad')
    expect(a.namedMembers.quad).toHaveLength(6)
    expect(a.mul.x01).toBeGreaterThan(analyzeLey(pts, L, ctx, R.leyRules.all(), []).mul.x01)
  })
  it.each([false, true])('the 3 × 3 well-field survives additional crossings: %s', extraCrossings => {
    const pts: LeyPoint[] = []
    for (const x of [-0.5, 0, 0.5]) for (const y of [-0.5, 0, 0.5]) pts.push(P(`${x},${y}`, x, y))
    const g = (x: number, y: number) => ({ x, y })
    const lines = [
      through('r1', g(-0.5, -0.5), g(0.5, -0.5)), through('r2', g(-0.5, 0), g(0.5, 0)), through('r3', g(-0.5, 0.5), g(0.5, 0.5)),
      through('c1', g(-0.5, -0.5), g(-0.5, 0.5)), through('c2', g(0, -0.5), g(0, 0.5)), through('c3', g(0.5, -0.5), g(0.5, 0.5)),
      through('d1', g(-0.5, -0.5), g(0.5, 0.5)), through('d2', g(-0.5, 0.5), g(0.5, -0.5)),
    ]
    if (extraCrossings) {
      // The new horizontal line crosses all three existing columns, giving 12 hubs.
      for (const x of [-0.5, 0, 0.5]) pts.push(P(`${x},0.8`, x, 0.8))
      lines.push(through('r4', g(-0.5, 0.8), g(0.5, 0.8)))
    }
    const a = run(pts, lines)
    expect(a.model.active.length).toBe(extraCrossings ? 9 : 8)
    expect([...a.model.degree.values()].filter(n => n >= 2)).toHaveLength(extraCrossings ? 12 : 9)
    expect(a.named).toContain('grid')
    expect(a.named).not.toContain('pappus')
    expect(a.model.degree.get('0,0')).toBe(4)
    const withoutNamed = analyzeLey(pts, lines, ctx, R.leyRules.all(), [])
    expect(a.mul['0,0']).toBeGreaterThan(withoutNamed.mul['0,0'])
    expect(a.namedMembers.grid).toHaveLength(9)
    if (extraCrossings) expect(a.byFamily['named.grid']['0,0.8']).toBe(0)
    const withoutOneDiagonal = run(pts, lines.filter(l => l.id !== 'd2' && l.id !== 'r4'))
    expect(withoutOneDiagonal.named).not.toContain('grid')
  })
  it('Pappus 9₃: nine lines, three through every node', () => {
    const { pts, lines } = pappus()
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeLessThan(1)
    const a = run(pts, lines)
    expect(a.model.active.length).toBe(9)
    for (const p of pts) expect(a.model.degree.get(p.id)).toBe(3)
    expect(a.named).toContain('pappus')
    expect(a.namedMembers.pappus).toHaveLength(9)
    expect(a.mean).toBeGreaterThan(analyzeLey(pts, lines, ctx, R.leyRules.all(), []).mean)
  })
  it('Desargues 10₃: two triangles in perspective', () => {
    const O = { x: 0, y: 0.75 }
    const A = { x: -0.55, y: -0.35 }, B = { x: 0.05, y: -0.6 }, C = { x: 0.6, y: -0.3 }
    const k = (p: LeyVec, t: number) => ({ x: O.x + (p.x - O.x) * t, y: O.y + (p.y - O.y) * t })
    const A2 = k(A, 0.55), B2 = k(B, 0.4), C2 = k(C, 0.7)
    const Pp = X(A, B, A2, B2), Q = X(B, C, B2, C2), Rr = X(C, A, C2, A2)
    let pts = [P('o', O.x, O.y), P('a', A.x, A.y), P('b', B.x, B.y), P('c', C.x, C.y), P('a2', A2.x, A2.y), P('b2', B2.x, B2.y), P('c2', C2.x, C2.y), P('p', Pp.x, Pp.y), P('q', Q.x, Q.y), P('r', Rr.x, Rr.y)]
    const s = 0.95 / Math.max(...pts.map(p => Math.hypot(p.x, p.y)))
    pts = pts.map(p => ({ ...p, x: p.x * s, y: p.y * s }))
    const at = (id: string) => pts.find(p => p.id === id)!
    const pairs = [['o', 'a'], ['o', 'b'], ['o', 'c'], ['a', 'b'], ['a2', 'b2'], ['b', 'c'], ['b2', 'c2'], ['c', 'a'], ['c2', 'a2'], ['p', 'q']]
    const a = run(pts, pairs.map(([u, v], i) => through(`d${i}`, at(u), at(v))), { ...ctx, tol: 0.01 })
    expect(a.model.active.length).toBe(10)
    expect(a.named).toContain('desargues')
  })
})

describe('ley map in the economy', () => {
  const fixture = () => deserialize(readFileSync('tests/fixtures/sim/ch4_120h.txt', 'utf8'))
  it('opens at ward V with research, multiplies generator output, and scales unity seals', () => {
    const s = fixture()
    const g = new Game(s)
    expect(g.leyOpen()).toBe(false)
    s.ward = 5
    s.research.push('r.ley')
    g.invalidate('stats')
    expect(g.leyOpen()).toBe(true)
    const gens = g.leyPoints().filter(p => p.gen)
    expect(gens.length).toBeGreaterThanOrEqual(3)
    const before = g.flow.produce.mana ?? 0
    const pos: Record<string, { x: number; y: number }> = {}
    gens.slice(0, 3).forEach((p, i) => { pos[p.id] = { x: -0.5 + 0.5 * i, y: 0 } })
    g.setLey({ pos, lines: [{ id: 'l1', a: { x: -0.5, y: 0 }, b: { x: 0.5, y: 0 } }] })
    expect(g.ley().model.active.length).toBe(1)
    expect(g.nodeEnv(s.blueprint.nodes.find(n => n.id === gens[0].id)!).ley).toBeCloseTo(threePointMultiplier(.4 * 14 / 9), 12)
    g.state.res.insight = g.state.res.insight.max('1e40')
    expect(g.researchReady('r.d.ley.line')).toBe(true)
    expect(g.researchCost('r.d.ley.line').insight.gt(g.state.res.insight)).toBe(true)
    expect(g.researchN('r.d.ley.line')).toBe(0)
    const levels = R.research.must('r.d.ley.line').levels!
    for (let level = 0; level < levels; level++) {
      // Pay the current multi-currency bill instead of relying on an obsolete fixture budget.
      for (const [currency, cost] of Object.entries(g.researchCost('r.d.ley.line')))
        g.state.res[currency] = cost
      expect(g.researchN('r.d.ley.line', 1)).toBe(1)
    }
    expect(g.researchLevel('r.d.ley.line')).toBe(levels)
    expect(g.nodeEnv(s.blueprint.nodes.find(n => n.id === gens[0].id)!).ley).toBeCloseTo(threePointMultiplier(.8 * 14 / 9), 12)
    expect(g.flow.produce.mana ?? 0).toBeGreaterThan(Number(before))
    expect(g.leySealFactor()).toBeGreaterThan(1)
  })
  it('the ley map is kept through unity', () => {
    const s = fixture()
    s.ward = 5
    s.research.push('r.ley')
    s.ley = { pos: { n1: { x: 0.1, y: 0.2 } }, lines: [{ id: 'l', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }] }
    s.prestige.crownCycle = new (s.life.crownTotal.constructor as any)(1e14)
    const g = new Game(s)
    g.bestCurveP = () => 1e5
    expect(g.unify().gt(0)).toBe(true)
    expect(g.state.ley.lines.length).toBe(1)
    expect(g.state.ley.pos.n1.x).toBe(0.1)
    expect(g.hasResearch('r.ley')).toBe(true)
  })
  it('ward V asks for the first real unity', () => {
    const w = R.wardTiers.all().find(t => t.tier === 5)!
    const s = fixture()
    s.ward = 4
    s.upgrades['rw.cap'] = 3
    const g = new Game(s)
    const req = w.requirements(g)
    expect(req.map(r => r.key)).toEqual(['ward.req.unity'])
    expect(req.every(r => r.ok)).toBe(true)
  })
})

import { bestLayout } from '../tools/simulator/ley_layouts'
describe('simulator ley layouts', () => {
  const mk = (cap: number, n: number) => {
    const lay = bestLayout(cap, n)!
    const pts = lay.pts.map((p, i) => P(`p${i}`, p.x, p.y))
    return { lay, a: run(pts, lay.lines, { ...ctx, tol: 0.01 }) }
  }
  it.each([[4, 7, 'quad'], [8, 10, 'grid'], [9, 11, 'pappus'], [10, 12, 'desargues']] as const)('cap %i with %i nodes → %s', (cap, n, id) => {
    const { lay, a } = mk(cap, n)
    expect(lay.id).toBe(id)
    expect(a.named).toContain(id)
    expect(a.model.active.length).toBe(lay.lines.length)
    for (const p of lay.pts) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(1)
  })
})
