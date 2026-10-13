import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc, type SigilDoc, type SubInfo } from '../src/core/sigil/types'
const P = Math.PI
const PHI = (1 + Math.sqrt(5)) / 2
const poly = (d: SigilDoc, prim: string, cx: number, cy: number, R_: number, rot = P / 2, extra: Record<string, number> = {}) =>
  addShape(d, prim, { cx, cy, R: R_, rot, ...extra }).doc
const circle = (d: SigilDoc, cx: number, cy: number, r: number) => addShape(d, 'circle', { cx, cy, r }).doc
const subAt = (d: SigilDoc, did: number, cx: number, cy: number, r: number, rot = 0) => addShape(d, 'sub', { did, cx, cy, r, rot }).doc
const T3 = defaultContext({ wardTier: 3, capacity: 200, precision: 0.03, symCap: 30 })
const line = (a: ReturnType<typeof analyze>, id: string) => a.lines.find(l => l.rule === id)
const fireSub = (total = 10): SubInfo => ({ output: { ...Object.fromEntries(Object.keys(emptyOutput()).map(k => [k, 0])), fire: total } as SubInfo['output'], total, load: 4, sym: 3 })
function emptyOutput() {
  return analyze(emptyDoc(), T3).output
}

describe('chapter III geometry', () => {
  it('a pentagon is an aether core from ward tier III', () => {
    const d = poly(emptyDoc(), 'pent', 0, 0, 0.5)
    expect(analyze(d, T3).output.aether).toBeGreaterThan(0)
    const t2 = analyze(d, defaultContext({ wardTier: 2, capacity: 200, precision: 0.03 }))
    expect(t2.output.aether ?? 0).toBe(0)
  })
  it('a sub-sigil yields its design output scaled by r² and adds load', () => {
    const ctx = { ...T3, sub: (did: number) => (did === 7 ? fireSub(10) : null) }
    const half = analyze(subAt(emptyDoc(), 7, 0, 0, 0.5), ctx)
    const full = analyze(subAt(emptyDoc(), 7, 0, 0, 0.9), ctx)
    expect(half.output.fire).toBeGreaterThan(0)
    expect(full.output.fire / half.output.fire).toBeCloseTo((0.9 / 0.5) ** 2, 1)
    expect(full.load).toBe(half.load)
    // Quality uses a continuous logarithmic compression above 100.
    const big = analyze(subAt(emptyDoc(), 7, 0, 0, 0.5), { ...T3, sub: () => fireSub(1000) })
    expect(big.output.fire / half.output.fire).toBeCloseTo(10 * (1 + Math.log(10)), 1)
    const none = analyze(subAt(emptyDoc(), 3, 0, 0, 0.5), ctx)
    expect(none.output.fire).toBe(0)
    expect(analyze(subAt(emptyDoc(), 7, 0, 0, 0.5), defaultContext({ wardTier: 2, capacity: 200, sub: ctx.sub })).output.fire).toBe(0)
  })
  it('harmony rewards concentric cores at a golden or octave ratio', () => {
    const base = poly(emptyDoc(), 'tri', 0, 0, 0.6)
    const golden = poly(base, 'tri', 0, 0, 0.6 / PHI, -P / 2)
    const off = poly(base, 'tri', 0, 0, 0.6 / 1.3, -P / 2)
    expect(line(analyze(golden, T3), 'st.harmony')?.count).toBeGreaterThan(0)
    expect(line(analyze(off, T3), 'st.harmony')).toBeUndefined()
  })
  it('pentad pairs a pentagon with a matching pentagram', () => {
    const d = poly(poly(emptyDoc(), 'pent', 0, 0, 0.6), 'star', 0, 0, 0.6, P / 2, { n: 5, k: 2 })
    expect(line(analyze(d, T3), 'st.pentad')?.count).toBe(1)
  })
  it('nest rewards a sub-sigil whose symmetry matches the parent', () => {
    const ctx = { ...T3, sub: () => fireSub(10) }
    let d = poly(emptyDoc(), 'tri', 0, 0, 0.8)
    d = subAt(d, 1, 0, 0, 0.35)
    const a = analyze(d, ctx)
    expect(line(a, 'st.nest')?.count).toBe(1)
    // A lone centred sub-sigil is rotation-invariant: with no frame there is nothing to match.
    expect(line(analyze(subAt(emptyDoc(), 1, 0, 0, 0.6), ctx), 'st.nest')).toBeUndefined()
  })
  it('the nineteen-circle flower and the golden pentagram are named sigils', () => {
    let d = emptyDoc()
    const r = 0.18
    const pts: [number, number][] = [[0, 0]]
    for (let i = 0; i < 6; i++) {
      const a = (2 * P * i) / 6
      pts.push([r * Math.cos(a), r * Math.sin(a)], [2 * r * Math.cos(a), 2 * r * Math.sin(a)])
      const b = a + P / 6
      pts.push([Math.sqrt(3) * r * Math.cos(b), Math.sqrt(3) * r * Math.sin(b)])
    }
    for (const [x, y] of pts) d = circle(d, x, y, r)
    expect(analyze(d, T3).named.map(n => n.id)).toContain('named.flower')
    let g = poly(emptyDoc(), 'pent', 0, 0, 0.7)
    g = poly(g, 'star', 0, 0, 0.7, P / 2, { n: 5, k: 2 })
    g = poly(g, 'pent', 0, 0, 0.7 * Math.cos((2 * P) / 5) / Math.cos(P / 5), P / 2 + P / 5)
    expect(analyze(g, T3).named.map(n => n.id)).toContain('named.golden')
  })
})

describe('chapter III game', () => {
  const chapter3Game = () => {
    const g = new Game(newState())
    g.state.ward = 3
    g.state.research.push('r.pent', 'r.sub')
    for (const id of ['core.pent', 'core.sub']) g.state.rules[id] = 'mastered'
    g.invalidate('stats')
    return g
  }
  it('embedded designs resolve, refresh after edits and ignore cycles', () => {
    const g = chapter3Game()
    const child = g.createDesign('child', circle(poly(emptyDoc(), 'tri', 0, 0, 0.5), 0, 0, 0.5))
    const did = Number(child.slice(1))
    const parent = g.createDesign('parent', subAt(emptyDoc(), did, 0, 0, 0.6))
    const a1 = g.analysisFor(parent)!
    expect(a1.output.fire).toBeGreaterThan(0)
    g.saveDesign(child, poly(emptyDoc(), 'tri', 0, 0, 0.5))
    const a2 = g.analysisFor(parent)!
    expect(a2.output.fire).toBeGreaterThan(0)
    expect(a2.output.fire).toBeLessThan(a1.output.fire)
    // cycle: child embeds parent
    g.saveDesign(child, subAt(circle(poly(emptyDoc(), 'tri', 0, 0, 0.5), 0, 0, 0.5), Number(parent.slice(1)), 0, 0, 0.2))
    expect(() => g.analysisFor(parent)).not.toThrow()
    expect(g.analysisFor(parent)!.output.fire).toBeGreaterThan(0)
    // self-embedding contributes nothing
    const selfId = g.createDesign('self', emptyDoc())
    g.saveDesign(selfId, subAt(emptyDoc(), Number(selfId.slice(1)), 0, 0, 0.5))
    expect(g.analysisFor(selfId)!.total).toBe(0)
  })
  it('nesting depth follows learned sub-sigil capabilities', () => {
    const g = chapter3Game()
    const leaf = g.createDesign('leaf', circle(poly(emptyDoc(), 'tri', 0, 0, 0.5), 0, 0, 0.5))
    const mid = g.createDesign('mid', subAt(emptyDoc(), Number(leaf.slice(1)), 0, 0, 0.8))
    const top = g.createDesign('top', subAt(emptyDoc(), Number(mid.slice(1)), 0, 0, 0.8))
    expect(g.analysisFor(mid)!.output.fire).toBeGreaterThan(0)
    expect(g.analysisFor(top)!.output.fire).toBe(0)
    expect(g.economicSubDepth()).toBe(1)
    g.state.research.push('r.sub.depth2')
    g.invalidate('stats')
    expect(g.economicSubDepth()).toBe(2)
    expect(g.analysisFor(top)!.output.fire).toBeGreaterThan(0)
  })
  it('ward tier III opens the third sky; aether survives reforge and aether upgrades persist', () => {
    const g = chapter3Game()
    expect(g.skyOpen('III')).toBe(true)
    g.state.ward = 2
    expect(g.skyOpen('III')).toBe(false)
    g.state.ward = 3
    g.state.res.aether = new Decimal(500)
    g.state.upgrades['a.k'] = 2
    g.state.upgrades['u.aff.fire'] = 3
    R.prestige.get('reforge')!.apply(g.state, g.stats)
    expect(g.state.res.aether.toNumber()).toBe(500)
    expect(g.state.upgrades['a.k']).toBe(2)
    expect(g.state.upgrades['u.aff.fire']).toBeUndefined()
  })
  it('the inner crown ring can keep the second sky through ascension', () => {
    const g = chapter3Game()
    g.state.stars = ['s2.lens', 'c.k2', 'c2.keep']
    g.invalidate('stats')
    R.prestige.get('ascend')!.apply(g.state, g.stats)
    expect(g.state.stars).toContain('s2.lens')
    const h = chapter3Game()
    h.state.stars = ['s2.lens']
    h.invalidate('stats')
    R.prestige.get('ascend')!.apply(h.state, h.stats)
    expect(h.state.stars).not.toContain('s2.lens')
  })
  it('reforge peak rate is tracked, persisted and loads from older saves', () => {
    const g = new Game(newState())
    g.state.run.peak = 12
    const back = deserialize(serialize(g.state))
    expect(back.run.peak).toBe(12)
    const old = newState()
    delete (old.run as { peak?: number }).peak
    expect(() => new Game(deserialize(serialize(old))).tick(1)).not.toThrow()
  })
  it('chapter III content is registered', () => {
    expect(R.wardTiers.all().some(w => w.tier === 3)).toBe(true)
    expect(R.stars.all().filter(s => s.sky === 'III')).toHaveLength(12)
    expect(R.stars.all().filter(s => s.id.startsWith('c2.'))).toHaveLength(8)
    expect(R.trials.all().filter(t => t.tier === 3)).toHaveLength(3)
    for (const s of R.stars.all()) for (const q of s.requires) expect(R.stars.get(q), `${s.id} → ${q}`).toBeTruthy()
  })
})
