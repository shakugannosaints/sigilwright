import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { itriVertices } from '../src/content/primitives/itri'
import { Game, designP } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { BAL } from '../src/content/economy/balance'
import { yantraDoc as simYantra } from '../tools/simulator/yantra'
import { endingReached, albumCheck, albumMul, albumSignature, albumSlotsOpen, albumThreshold, enshrine, rewriteLevels } from '../src/content/economy/chapter6'

const T6 = defaultContext({ wardTier: 6, capacity: 600, precision: 0.01, symCap: 30 })
const line = (a: ReturnType<typeof analyze>, id: string) => a.lines.find(l => l.rule === id)
const itri = (d: SigilDoc, ax: number, ay: number, rot: number, h: number, w: number) => addShape(d, 'itri', { ax, ay, rot, h, w }).doc

/** The searched Sri Yantra: nine triangles (B, A, W) on the axis x = 0. */
export function yantraDoc(): SigilDoc {
  const y = JSON.parse(readFileSync(new URL('./fixtures/yantra.json', import.meta.url), 'utf8')) as { tris: [number, number, number][] }
  let d = emptyDoc()
  for (const [B, A, W] of y.tris) d = itri(d, 0, A, B > A ? Math.PI / 2 : -Math.PI / 2, Math.abs(B - A), W)
  return d
}

describe('chapter VI · isosceles triangle', () => {
  it('apex, axis, height and half-base define the vertices', () => {
    const [A, L, Rr] = itriVertices({ ax: 0, ay: 0.5, rot: -Math.PI / 2, h: 1, w: 0.3 })
    expect(A).toEqual({ x: 0, y: 0.5 })
    expect(L.y).toBeCloseTo(-0.5, 9)
    expect(Rr.y).toBeCloseTo(-0.5, 9)
    expect(Math.abs(L.x - Rr.x)).toBeCloseTo(0.6, 9)
  })
  it('drag from apex to corner snaps the axis to a quarter turn', () => {
    const p = R.primitives.must('itri').create({ x: 0, y: 0.4 }, { x: 0.3, y: -0.4 }, { defaultSize: 0.2 } as never)
    expect(p.rot).toBeCloseTo(-Math.PI / 2, 9)
    expect(p.h).toBeCloseTo(0.8, 9)
    expect(p.w).toBeCloseTo(0.3, 9)
  })
  it('is a fire core', () => {
    const a = analyze(itri(emptyDoc(), 0, 0.3, -Math.PI / 2, 0.6, 0.3), T6)
    expect(a.cores.some(c => c.core.rule === 'core.itri' && c.core.element === 'fire')).toBe(true)
  })
})

describe('chapter VI · concurrence and shared axis', () => {
  it('three triangle edges through one point form a concurrence', () => {
    // Up triangle and down triangle sharing an axis, plus a third whose base passes through their edge crossing.
    let d = itri(emptyDoc(), 0, 0.6, -Math.PI / 2, 1.2, 0.6)
    d = itri(d, 0, -0.6, Math.PI / 2, 1.2, 0.6)
    const a0 = analyze(d, T6)
    expect(line(a0, 'st.concur')?.active ?? false).toBe(false)
    expect(line(a0, 'st.coaxis')?.active).toBe(true)
    // Edges of the two cross at y = 0, x = ±0.3; a base at y = 0 with half-width 0.3 passes through both.
    d = itri(d, 0, 0.45, Math.PI / 2 * -1, 0.45, 0.3)
    const a1 = analyze(d, T6)
    expect(line(a1, 'st.concur')?.active).toBe(true)
    expect(a1.total).toBeGreaterThan(a0.total * 1.2)
  })
  it('the searched Sri Yantra has many triple points and is recognised', () => {
    const a = analyze(yantraDoc(), T6)
    const c = line(a, 'st.concur')!
    expect(c.active).toBe(true)
    expect(c.points.length).toBeGreaterThanOrEqual(18)
    expect(a.named.map(n => n.id)).toContain('named.yantra')
  })
  it('bindu: a nested design at the centre draws on every concurrence', () => {
    const s = newState(); s.ward = 6; s.research = [...s.research, 'r.sub', 'r.itri', 'r.pent']
    const g = new Game(s)
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.state.upgrades['u.capacity'] = 40
    g.invalidate()
    let child = emptyDoc()
    child = addShape(child, 'tri', { cx: 0, cy: 0, R: 0.5, rot: Math.PI / 2 }).doc
    const cid = g.createDesign('child', child)
    const y = yantraDoc()
    const tris = JSON.parse(readFileSync(new URL('./fixtures/yantra.json', import.meta.url), 'utf8')).tris as [number, number, number][]
    // The axis point enclosed by the most triangles.
    const inside = (y: number) => tris.filter(([B, A]) => (y - B) * (y - A) < 0).length
    let cy = 0
    for (let y = -0.95; y <= 0.95; y += 0.01) if (inside(y) > inside(cy)) cy = y
    const withSub = addShape(y, 'sub', { did: Number(cid.slice(1)), cx: 0, cy, r: 0.12, rot: 0 }).doc
    const a = g.analyzeDoc(withSub)
    const l = line(a, 'st.bindu')
    console.log('bindu', l?.active, l?.count, a.total, g.analyzeDoc(y).total, a.features.shapes.map(x => x.prim + ':' + x.reason).join(','), cy, a.load, a.capacity)
    expect(l?.active).toBe(true)
  })
  it('nine triangles without triple points are not a yantra', () => {
    let d = emptyDoc()
    for (let i = 0; i < 9; i++) d = itri(d, 0, i % 2 ? -0.8 + i * 0.05 : 0.8 - i * 0.05, i % 2 ? Math.PI / 2 : -Math.PI / 2, 0.3 + i * 0.07, 0.2 + i * 0.03)
    const a = analyze(d, T6)
    expect(a.named.map(n => n.id)).not.toContain('named.yantra')
  })
})

describe('chapter VI · album', () => {
  const mk = () => {
    const s = newState()
    s.ward = 6
    s.research = [...s.research, 'r.itri']
    const g = new Game(s)
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.invalidate()
    return g
  }
  const binduYantra = (g: Game) => {
    let child = emptyDoc()
    child = addShape(child, 'tri', { cx: 0, cy: 0, R: 0.5, rot: Math.PI / 2 }).doc
    const cid = g.createDesign('child', child)
    return simYantra({ did: Number(cid.slice(1)), r: 0.12 })
  }
  it('signature uses structure rules only', () => {
    const a = analyze(yantraDoc(), T6)
    const sig = albumSignature(a)
    expect(sig.length).toBeGreaterThanOrEqual(2)
    for (const id of sig) expect(R.rules.get(id)!.phase).toBe('structure')
  })
  it('the quality floor increases moderately and the multiplier grows with log P', () => {
    expect(albumThreshold(5)).toBeCloseTo(albumThreshold(0) * 1.08 ** 5)
    expect(albumMul([])).toBe(1)
    expect(albumMul([{ P: 1000 } as never, { P: 100 } as never])).toBeCloseTo(1 + BAL.ch6.album.per * 5, 9)
  })
  it('the chronicle ends with seven works including a Sri Yantra', () => {
    const e = (named: string[] = []) => ({ named }) as never
    const six = Array.from({ length: 6 }, () => e())
    expect(endingReached([...six, e()])).toBe(false)
    expect(endingReached([...six.slice(1), e(['named.yantra'])])).toBe(false)
    expect(endingReached([...six, e(['named.yantra'])])).toBe(true)
  })
  it('enshrines a distinct work and refuses a clashing one', () => {
    const st = newState(); st.ward = 6; st.research = [...st.research, 'r.sub', 'r.itri', 'r.pent']
    const g = new Game(st)
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.state.upgrades['u.capacity'] = 40
    g.invalidate()
    const p0 = BAL.ch6.album.p0
    ;(BAL.ch6.album as { p0: number }).p0 = 0.01
    const doc = binduYantra(g)
    const did = g.createDesign('yantra', doc)
    const c = albumCheck(g, did)!
    expect(c.sig).toContain('st.bindu')
    expect(c.sig.length).toBe(3)
    expect(c.ok).toBe(true)
    expect(enshrine(g, did)).toBe(true)
    expect(g.state.album.length).toBe(1)
    expect(g.state.flags['ending']).toBeFalsy()
    expect(g.stats.get('output.mul')).toBeGreaterThan(1)
    const did2 = g.createDesign('yantra2', doc)
    const c2 = albumCheck(g, did2)!
    expect(c2.clash.length).toBe(1)
    expect(c2.ok).toBe(false)
    ;(BAL.ch6.album as { p0: number }).p0 = p0
  })
  it('rewrite levels count toward ward VI', () => {
    const g = mk()
    expect(rewriteLevels(g)).toBe(0)
    g.state.upgrades['rw.k'] = 3
    expect(rewriteLevels(g)).toBe(3)
  })
  it('album survives serialisation defaults', () => {
    const s = newState()
    expect(s.album).toEqual([])
    expect(designP).toBeTypeOf('function')
  })
})

describe('album slots', () => {
  it('open one by one with lifetime seals', () => {
    const s = newState(); s.ward = 6
    const g = new Game(s)
    expect(albumSlotsOpen(g)).toBe(3)
    const marks = BAL.ch6.album.slotSeals
    g.state.life.sealTotal = new Decimal(marks[3])
    expect(albumSlotsOpen(g)).toBe(4)
    g.state.life.sealTotal = new Decimal(marks[6])
    expect(albumSlotsOpen(g)).toBe(7)
    g.state.life.sealTotal = new Decimal(marks[11])
    expect(albumSlotsOpen(g)).toBe(12)
    expect(marks.length).toBe(BAL.ch6.album.slots)
  })
})
