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
import { graduationHex, graduationSamples } from '../src/content/testing/graduationPresets'
import { deserialize, serialize } from '../src/core/save/save'
import { endingReached, albumCheck, albumMul, albumSignature, albumSlotsOpen, albumThreshold, albumMethodShare, enshrine, rewriteLevels, GRADUATION_TASKS } from '../src/content/economy/chapter6'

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
  const portfolio = () => {
    const g = new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))
    g.state.res.insight = new Decimal('1e1000000'); g.state.res.aether = new Decimal('1e1000000');
    g.state.ward = 6; g.state.album = []
    g.state.life.sealTotal = new Decimal(1000)
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    // This checkpoint had not deepened vesica; two ordinary levels give the new assignment room.
    if (!g.state.research.includes('r.d.vesica')) g.state.research.push('r.d.vesica')
    g.state.researchLv['r.d.vesica'] = Math.max(2, g.state.researchLv['r.d.vesica'] ?? 0)
    g.invalidate()
    const child = g.createDesign('reference child', graduationHex())
    const works = graduationSamples(Number(child.slice(1))).map(w => ({ ...w, did: g.createDesign(w.name, w.doc) }))
    return { g, works, child }
  }
  it('signature uses structure rules only', () => {
    const a = analyze(yantraDoc(), T6)
    const sig = albumSignature(a)
    expect(sig.length).toBeGreaterThanOrEqual(2)
    for (const id of sig) expect(R.rules.get(id)!.phase).toBe('structure')
  })
  it('uses calibrated method floors and logarithmic rewards', () => {
    expect(GRADUATION_TASKS.map((_, i) => albumThreshold(i))).toEqual([200, 240, 180, 300, 180, 160, 300])
    expect(albumThreshold(11)).toBeGreaterThan(albumThreshold(7))
    expect(albumMul([])).toBe(1)
    expect(albumMul([{ P: 1000 } as never, { P: 100 } as never])).toBeCloseTo(1 + BAL.ch6.album.per * 5, 9)
  })
  it('requires all seven individually certified assignments and a final Sri Yantra', () => {
    const e = (slot: number, named: string[] = []) => ({ slot, named }) as never
    const six = Array.from({ length: 6 }, (_, i) => e(i))
    expect(endingReached([...six, e(6)])).toBe(false)
    expect(endingReached([...six.slice(1), e(6, ['named.yantra'])])).toBe(false)
    expect(endingReached([...six, e(6, ['named.yantra'])])).toBe(true)
    expect(endingReached(Array.from({ length: 7 }, () => e(0, ['named.yantra'])))).toBe(false)
  })
  it('accepts a real portfolio without maximum research or signature conflicts, then freezes certification', () => {
    const { g, works } = portfolio()
    delete g.state.flags.ending
    let endings = 0
    g.bus.on('ending', () => endings++)
    for (const w of works) {
      const check = albumCheck(g, w.did, w.slot)!
      expect(check.reqs.filter(r => !r.ok), w.name + ' P=' + check.P).toEqual([])
      expect(enshrine(g, w.did, w.slot)).toBe(true)
    }
    expect(g.state.album).toHaveLength(7)
    expect(endingReached(g.state.album)).toBe(true)
    expect(g.state.flags.ending).toBe(1)
    expect(endings).toBe(1)
    const certified = JSON.stringify(g.state.album)
    g.saveDesign(works[0].did, emptyDoc())
    expect(JSON.stringify(g.state.album)).toBe(certified)
    expect(endingReached(g.state.album)).toBe(true)
    expect(new Game(deserialize(serialize(g.state))).state.album).toEqual(g.state.album)
  })
  it('blocks casual geometry, the wrong method, child-only methods, and token decoration', () => {
    const { g, works, child } = portfolio()
    let casual = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: Math.PI / 2 }).doc
    casual = addShape(casual, 'circle', { cx: 0, cy: 0, r: .4 }).doc
    const did = g.createDesign('casual', casual), check = albumCheck(g, did, 0)!
    expect(check.methodShare).toBeGreaterThan(.15)
    expect(check.reqs.find(r => r.key === 'album.req.P')?.ok).toBe(false)
    const wrong = albumCheck(g, works[3].did, 0)!
    expect(wrong.P).toBeGreaterThan(wrong.need)
    expect(wrong.methodShare).toBe(0)
    const sub = addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .7, rot: 0 }).doc
    expect(albumMethodShare(g.analyzeDoc(sub), ['st.incircle'])).toBe(0)
    let token = addShape(sub, 'tri', { cx: .82, cy: 0, R: .1, rot: 0 }).doc
    token = addShape(token, 'circle', { cx: .82, cy: 0, r: .05 }).doc
    const tiny = albumCheck(g, g.createDesign('token', token), 0)!
    expect(tiny.P).toBeGreaterThan(tiny.need)
    expect(tiny.methodShare).toBeLessThan(.15)
    expect(tiny.ok).toBe(false)
  })
  it('allows shared structure styles, but blocks copies and reuse of the same source', () => {
    const { g, works } = portfolio()
    expect(enshrine(g, works[0].did, 0)).toBe(true)
    const copy = { ...works[0].doc, shapes: works[0].doc.shapes.map((s, i) => ({ ...s, id: 'copy' + i, seq: i + 20 })) }
    const copied = g.createDesign('renamed copy', copy)
    expect(albumCheck(g, copied, 1)!.clash).toHaveLength(1)
    expect(enshrine(g, copied, 1)).toBe(false)
    expect(enshrine(g, works[0].did, 1)).toBe(false)
    expect(enshrine(g, works[1].did, 1)).toBe(true)
    const [a, b] = g.state.album
    expect(a.sig.filter(r => b.sig.includes(r)).length).toBeGreaterThan(1)
    // A certification unlocks additional junction capacity. A dense drawing can
    // legitimately improve with that progression; certify its current score first.
    const current = albumCheck(g, works[0].did, 0)!
    expect(current.reqs.find(r => r.key === 'album.req.better')?.ok).toBe(current.P > a.P)
    if (current.P > a.P) expect(enshrine(g, works[0].did, 0)).toBe(true)
    expect(albumCheck(g, works[0].did, 0)!.reqs.find(r => r.key === 'album.req.better')?.ok).toBe(false)
  })
  it('keeps legacy works/bonuses and completed endings, and recertifies a legacy source in place', () => {
    const { g, works } = portfolio()
    g.state.album = works.map(w => ({ id: 'legacy' + w.slot, did: w.did, name: w.name, doc: w.doc, P: 250, sig: [], named: w.slot === 6 ? ['named.yantra'] : [], at: 0 }))
    delete g.state.flags.ending
    const previous = albumMul(g.state.album)
    const h = new Game(deserialize(serialize(g.state)))
    expect(JSON.stringify(h.state.album)).toBe(JSON.stringify(g.state.album))
    expect(h.state.flags.ending).toBe(1)
    expect(endingReached(h.state.album)).toBe(false)
    expect(albumMul(h.state.album)).toBe(previous)
    expect(enshrine(h, works[0].did, 0)).toBe(true)
    expect(h.state.album).toHaveLength(7)
    expect(h.state.album.filter(e => e.slot === undefined)).toHaveLength(6)
    expect(h.state.flags.ending).toBe(1)
  })
  it('keeps slots already unlocked in legacy saves', () => {
    const { g, works } = portfolio()
    g.state.life.sealTotal = new Decimal(0)
    expect(albumCheck(g, works[4].did, 4)!.reqs.find(r => r.key === 'album.req.slot')?.ok).toBe(true)
    expect(enshrine(g, works[1].did, 1)).toBe(true)
    expect(enshrine(g, works[0].did, 0)).toBe(true)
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
  it('opens graduation slots through completed works, and free slots after graduation', () => {
    const s = newState(); s.ward = 6
    const g = new Game(s)
    expect(albumSlotsOpen(g)).toBe(3)
    const marks = BAL.ch6.album.slotSeals
    g.state.life.sealTotal = new Decimal(marks[3])
    expect(albumSlotsOpen(g)).toBe(3)
    g.state.life.sealTotal = new Decimal(marks[6])
    expect(albumSlotsOpen(g)).toBe(3)
    for (let i = 0; i < 6; i++) {
      g.state.flags[`album.${i}.3`] = 1
      expect(albumSlotsOpen(g)).toBe(Math.max(3, i + 2))
    }
    expect(albumSlotsOpen(g)).toBe(7)
    g.state.life.sealTotal = new Decimal(marks[11])
    expect(albumSlotsOpen(g)).toBe(7)
    g.state.flags.ending = 1
    g.state.life.sealTotal = new Decimal(0)
    expect(albumSlotsOpen(g)).toBe(12)
    expect(marks.length).toBe(BAL.ch6.album.slots)
  })
})
