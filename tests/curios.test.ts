import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { importDesign } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { findResonance } from '../src/core/sigil/resonance'
import { albumCheck } from '../src/content/economy/chapter6'

const CTX = defaultContext({ wardTier: 6, capacity: 2000, precision: 0.005, symCap: 40 })
const minors = () => R.named.all().filter(n => n.minor)

describe('R7 curios', () => {
  it('registers many curios, each with a sample and no permanent multiplier', () => {
    expect(minors().length).toBeGreaterThanOrEqual(34)
    expect(R.leyNamed.all().filter(n => n.minor).length).toBe(2)
    for (const n of minors()) {
      expect(n.sample, n.id).toBeTypeOf('function')
      for (const m of n.bonus) expect(m.stat, n.id).toBe('start.mana')
    }
    for (const n of R.leyNamed.all().filter(x => x.minor)) expect(n.weight).toBe(0)
    // Every curio reward key in the balance table is used by exactly one figure.
    const used = [...minors().map(n => n.id.replace('named.c.', '')), ...R.leyNamed.all().filter(n => n.minor).map(n => n.id.replace('c.', ''))]
    expect(used.sort()).toEqual(Object.keys(BAL.curio).sort())
  })
  it('floors name real upgrades and bursts name real resources', () => {
    for (const r of Object.values(BAL.curio) as { floor?: { up: string }; burst?: { res: string } }[]) {
      if (r.floor) expect(R.upgrades.get(r.floor.up), r.floor.up).toBeTruthy()
      if (r.burst) expect(R.resources.get(r.burst.res), r.burst.res).toBeTruthy()
    }
  })
  for (const n of R.named.all().filter(x => x.minor)) {
    it(`sample of ${n.id} is recognised`, () => {
      const a = analyze(n.sample!(), CTX)
      expect(a.named.map(x => x.id)).toContain(n.id)
    })
  }
  for (const n of R.named.all().filter(x => !x.minor)) {
    it(`atlas sample of major ${n.id} is recognised`, () => {
      expect(n.sample, n.id).toBeTypeOf('function')
      expect(analyze(n.sample!(), CTX).named.map(x => x.id)).toContain(n.id)
    })
  }
  it('an empty ward and a lone triangle stay quiet', () => {
    const lone = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.8, rot: Math.PI / 2 }).doc
    expect(analyze(lone, CTX).named.filter(x => R.named.get(x.id)?.minor)).toEqual([])
    expect(analyze(emptyDoc(), CTX).named).toEqual([])
  })
  it("the player's own four-hexagon design counts as 二十四气", () => {
    const code = 'SWD1.eNqrVspTslJ6OWPr09n7FIyUdJSKlayiq5UylazMdJQKgFIZqRVA0TIlq2ql5AolKwMdpeRKMBWkZGWoo1SUXwKk9UzNDcwtzWprdcBazYnXaqBnbmFqbGkB02pBglaYHkvi9eii22cIlAdpTs4sSs5Jxa6_CORMCzMzAyPT2trYWgBSNFHM'
    const d = importDesign(code)
    expect(d).toBeTruthy()
    const a = analyze(d!.doc, defaultContext({ wardTier: 2, capacity: 60, precision: 0.02 }))
    expect(a.named.map(x => x.id)).toContain('named.c.solar')
  })
})

describe('R7 curio rewards', () => {
  const trio = () => R.named.get('named.c.trio')!.sample!()
  const fresh = () => { const g = new Game(newState()); g.state.flags.altar = 1; g.invalidate('stats'); return g }
  it('pays once on collection and keeps the floor through a reforge', () => {
    const g = fresh()
    g.notice(g.analyzeDoc(trio()))
    g.collectNamed('named.c.trio')
    expect(g.state.named['named.c.trio']).toBeTruthy()
    expect(g.state.upgrades['u.aff.fire']).toBe(2)
    g.state.upgrades['u.aff.fire'] = 5
    g.notice(g.analyzeDoc(trio()))
    g.collectNamed('named.c.trio')
    expect(g.state.upgrades['u.aff.fire']).toBe(5)
    g.state.run.manaTotal = new Decimal(1e12)
    g.invalidate('stats')
    expect(g.canReforge()).toBe(true)
    g.reforge()
    expect(g.state.upgrades['u.aff.fire']).toBe(2)
    expect(g.curioFloors()['u.aff.fire']).toBe(2)
  })
  it('floors wait for their upgrade to become visible', () => {
    const g = new Game(newState())
    g.state.named['named.c.trio'] = 1
    g.applyCurioFloors()
    expect(g.state.upgrades['u.aff.fire'] ?? 0).toBe(0)
    g.state.flags.altar = 1
    g.tick(0.6)
    expect(g.state.upgrades['u.aff.fire']).toBe(2)
  })
  it('bursts pay minutes of current production; cuts pay a share of the prestige payout', () => {
    const g = fresh()
    g.createDesign('a', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.9, rot: Math.PI / 2 }).doc)
    const rate = g.rate('mana')
    const m0 = g.state.res.mana.toNumber()
    g.grantCurio({ burst: { res: 'mana', min: 5 } })
    expect(g.state.res.mana.toNumber() - m0).toBeCloseTo(rate.toNumber() * 300, 3)
    g.state.run.manaTotal = new Decimal(1e14)
    g.invalidate('stats')
    const want = g.reforgeGain().mul(0.1).floor()
    const s0 = g.state.res.stardust, t0 = g.state.life.stardustTotal
    g.grantCurio({ cut: { layer: 'reforge', frac: 0.1 } })
    expect(g.state.res.stardust.sub(s0).eq(want)).toBe(true)
    expect(g.state.life.stardustTotal.sub(t0).eq(want)).toBe(true)
  })
  it('start-mana curios add to the run start only', () => {
    const g = fresh()
    const base = g.stats.get('start.mana')
    g.state.named['named.c.moon'] = 1
    g.invalidate('stats')
    expect(g.stats.get('start.mana')).toBe(base + BAL.curio.moon.startMana)
    expect(g.stats.get('output.mul')).toBe(new Game(newState()).stats.get('output.mul'))
  })
  it('near-miss hints stay with the major figures', () => {
    const d = R.named.get('named.c.moon')!.sample!()
    d.shapes[1].p.cx += 0.02
    const hints = findResonance(d, CTX, analyze(d, CTX))
    expect(hints.some(h => h.id.startsWith('named.c.'))).toBe(false)
  })
  it('album entries list only major figures', () => {
    const g = new Game(newState())
    g.state.ward = 6
    const id = g.createDesign('h', R.named.get('named.c.hourglass')!.sample!())
    const c = albumCheck(g, id)!
    expect(c.named.every(id => !R.named.get(id)?.minor)).toBe(true)
  })
})

describe('ley curios in the economy', () => {
  it('accepts a prebuilt ley curio only after the map opens, rewards once and leaves analysis intact', async () => {
    const { readFileSync } = await import('node:fs')
    const { deserialize } = await import('../src/core/save/save')
    const s = deserialize(readFileSync('tests/fixtures/sim/ch4_120h.txt', 'utf8'))
    s.ward = 4
    s.research = s.research.filter(id => id !== 'r.ley')
    const g = new Game(s)
    g.invalidate('stats')
    const pts = g.leyPoints()
    expect(pts.length).toBeGreaterThanOrEqual(6)
    // A triangle with a node at each corner and each midpoint: three active lines, pairwise meeting at nodes.
    const A = { x: -0.6, y: -0.4 }, B = { x: 0.6, y: -0.4 }, C = { x: 0, y: 0.6 }
    const mid = (p: typeof A, q: typeof A) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })
    const at = [A, B, C, mid(A, B), mid(B, C), mid(A, C)]
    const pos: Record<string, { x: number; y: number }> = {}
    pts.slice(0, 6).forEach((p, i) => { pos[p.id] = at[i] })
    const before = g.state.res.mana
    g.setLey({ pos, lines: [{ id: 'a', a: A, b: B }, { id: 'b', a: B, b: C }, { id: 'c', a: A, b: C }] })
    const reward = vi.spyOn(g, 'grantCurio')
    expect(g.ley().named).toContain('c.ltrio')
    expect(g.namedDiscovered('c.ltrio', true)).toBe(true)
    expect(g.collectNamed('c.ltrio', true)).toBe(false)
    expect(g.state.flags['ley.c.ltrio']).toBeUndefined()
    expect(reward).not.toHaveBeenCalled()
    g.state.ward = 5; g.invalidate()
    g.ley()
    expect(g.state.flags['ley.c.ltrio']).toBeUndefined()
    expect(reward).not.toHaveBeenCalled()
    g.state.research.push('r.ley'); g.invalidate()
    const a = g.ley()
    expect(a).toBeDefined()
    expect(a.named).toContain('c.ltrio')
    expect(g.canCollectNamed('c.ltrio', true)).toBe(true)
    expect(g.collectNamed('c.ltrio', true)).toBe(true)
    expect(g.state.flags['ley.c.ltrio']).toBe(1)
    expect(reward).toHaveBeenCalledTimes(1)
    expect(() => g.flow).not.toThrow()
    const after = g.state.res.mana
    g.invalidate('flow')
    g.ley()
    expect(g.collectNamed('c.ltrio', true)).toBe(false)
    expect(reward).toHaveBeenCalledTimes(1)
    expect(g.state.res.mana.eq(after)).toBe(true)
    expect(after.gte(before)).toBe(true)
    reward.mockRestore()
  })
})
