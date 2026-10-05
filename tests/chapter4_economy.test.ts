import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc } from '../src/core/sigil/types'
import { BAL } from '../src/content/economy/balance'
import { sealBonus } from '../src/content/economy/chapter4'

const P = Math.PI
const withTune = (tune: Record<string, number>) => {
  const c = defaultContext({ wardTier: 4, capacity: 400, precision: 0.01, symCap: 30 })
  return { ...c, tune: (k: string, base: number) => (k in tune ? base + tune[k] : c.tune(k, base)) }
}
const line = (a: ReturnType<typeof analyze>, id: string) => a.lines.find(l => l.rule === id)
const ward4 = () => {
  const s = newState()
  s.ward = 4
  s.life.ascensions = 3
  s.prestige.crownCycle = new Decimal(BAL.ch4.unity.crown * 4)
  s.res.crown = new Decimal(50)
  s.res.stardust = new Decimal(1e30)
  s.res.aether = new Decimal(1e5)
  s.stars = ['s.dawn', 's4.arc']
  s.research = [...s.research, 'r.arc', 'r.d.stream']
  s.researchLv = { 'r.d.stream': 3 }
  s.upgrades = { 'rw.k': 1, 'a.k': 2 }
  return s
}

describe('chapter IV economy', () => {
  it('ward IV asks for lifetime crowns and a strong generator; sky IV opens at tier IV', () => {
    const g = new Game(newState())
    g.state.ward = 3
    const w = g.nextWardTier()
    expect(w?.tier).toBe(4)
    const reqs = g.wardRequirements()
    expect(reqs.map(r => r.key)).toEqual(['ward.req.crownTotal', 'ward.req.nested', 'ward.req.research'])
    expect(g.skyOpen('IV')).toBe(false)
    g.state.ward = 4
    expect(g.skyOpen('IV')).toBe(true)
  })
  it('unity: seals from crowns, clears the ascension layer, keeps designs, research and rewrites', () => {
    const g = new Game(ward4())
    g.bestCurveP = () => BAL.ch4.unity.designP + 1
    expect(g.unityGain().toNumber()).toBe(Math.floor(4 ** BAL.ch4.unity.pow))
    expect(g.canUnify()).toBe(true)
    const gain = g.unify()
    const s = g.state
    expect(gain.toNumber()).toBe(2)
    expect(s.res.seal.toNumber()).toBe(2)
    expect(s.life.sealTotal.toNumber()).toBe(2)
    expect(s.life.unities).toBe(1)
    expect(s.res.crown.toNumber()).toBe(0)
    expect(s.res.stardust.toNumber()).toBe(0)
    expect(s.res.aether.toNumber()).toBe(0)
    expect(s.prestige.crownCycle.toNumber()).toBe(0)
    expect(s.stars).toEqual(['s.dawn'])
    expect(s.upgrades).toEqual({ 'rw.k': 1 })
    expect(s.research).toContain('r.arc')
    expect(s.research).toContain('r.d.stream')
    expect(s.researchLv).toEqual({ 'r.d.stream': 3 })
    expect(s.ward).toBe(4)
    // A second unity waits for new crowns.
    expect(g.canUnify()).toBe(false)
  })
  it('unity asks for a curve generator of the required quality', () => {
    const g = new Game(ward4())
    g.bestCurveP = () => BAL.ch4.unity.designP - 1
    expect(g.canUnify()).toBe(false)
  })
  it('«恒辉» keeps the first constellation through unity', () => {
    const s = ward4()
    s.upgrades['rw.keep'] = 1
    const g = new Game(s)
    g.bestCurveP = () => 1e4
    g.unify()
    expect(g.state.stars).toEqual(['s.dawn'])
  })
  it('rewrites survive reforge and ascension', () => {
    const s = ward4()
    s.upgrades = { 'rw.petal': 1, 'u.ink': 3, 'a.k': 1 }
    R.prestige.must('reforge').apply(s, new Game(s).stats)
    expect(s.upgrades['rw.petal']).toBe(1)
    R.prestige.must('ascend').apply(s, new Game(s).stats)
    expect(s.upgrades).toEqual({ 'rw.petal': 1 })
  })
  it('seals gently multiply output without dust or crown feedback', () => {
    const s = newState()
    const base = new Game(s).stats.get('output.mul')
    s.life.sealTotal = new Decimal(4)
    const g = new Game(s)
    const b = sealBonus(4)
    expect(g.stats.get('output.mul')).toBeCloseTo(base * b.output, 6)
    expect(b.crown).toBe(1)
    expect(b.dust).toBe(1)
  })
  it('from ward IV the best curve generator multiplies ascension crowns', () => {
    const g = new Game(ward4())
    g.bestCurveP = () => BAL.ch4.crownCurveDiv
    expect(g.crownCurveFactor()).toBeCloseTo(1.5, 6)
    g.state.ward = 3
    expect(g.crownCurveFactor()).toBe(1)
  })
  it('seal fields survive save / load', () => {
    const s = ward4()
    s.life.sealTotal = new Decimal(7)
    s.life.unities = 2
    const t = deserialize(serialize(s))
    expect(t.life.sealTotal.toNumber()).toBe(7)
    expect(t.life.unities).toBe(2)
  })
  it('rewrite hooks: petal capacity, ward locks, harmony ratios, echo decay', () => {
    // Two triangles in one petal of a 3-rose: «繁瓣» lets both be chambered.
    let d = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.98, rot: P / 2, n: 3 }).doc
    d = addShape(d, 'tri', { cx: 0, cy: 0.62, R: 0.07, rot: P / 2 }).doc
    d = addShape(d, 'tri', { cx: 0, cy: 0.82, R: 0.06, rot: P / 2 }).doc
    const one = analyze(d, withTune({})), two = analyze(d, withTune({ 'rw.petal': 1 }))
    expect(line(one, 'st.petal')).toBeFalsy()
    expect(line(two, 'st.petal')).toBeTruthy()
    // Harmony at 3:2 appears with «三五和声».
    let h = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: P / 2 }).doc
    h = addShape(h, 'tri', { cx: 0, cy: 0, R: 0.4, rot: P / 2 }).doc
    const tc = (x: Record<string, number>) => ({ ...withTune(x), wardTier: 4 })
    expect(line(analyze(h, tc({})), 'st.harmony')).toBeFalsy()
    expect(line(analyze(h, tc({ 'rw.harmony': 1 })), 'st.harmony')).toBeTruthy()
    // Echo decay 0.7 pays more for the same rings.
    let e = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.3, rot: P / 2 }).doc
    for (const r of [0.4, 0.5, 0.6]) e = addShape(e, 'circle', { cx: 0, cy: 0, r }).doc
    const e6 = line(analyze(e, withTune({})), 'st.echo')!, e7 = line(analyze(e, withTune({ 'st.echo.decay': 0.1 })), 'st.echo')!
    expect(e7.mul!).toBeGreaterThan(e6.mul!)
  })
  it('«恒精» holds the precision floor at the lowest record through unity', () => {
    const s = ward4()
    s.stars = [...s.stars, 's.fine']
    const g = new Game(s)
    const low = g.precision()
    expect(s.life.precisionBest).toBeCloseTo(low, 9)
    g.bestCurveP = () => 1e4
    g.unify()
    expect(g.precision()).toBeCloseTo(low, 9)
    expect(R.upgrades.must('rw.fine').visible(g.state)).toBe(false)
    g.state.life.unities = 2
    expect(R.upgrades.must('rw.fine').visible(g.state)).toBe(true)
    g.state.upgrades['rw.fine'] = 1
    g.invalidate('stats')
    expect(g.precision()).toBeCloseTo(low * 0.8, 9)
  })
})
