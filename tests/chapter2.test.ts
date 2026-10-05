import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc, FUSED_ELEMENTS, FUSIONS, type SigilDoc } from '../src/core/sigil/types'
import { zeroFlow } from '../src/core/graph/types'
import { BAL } from '../src/content/economy/balance'

const P = Math.PI
const poly = (d: SigilDoc, prim: string, cx: number, cy: number, R_: number, rot = P / 2) => addShape(d, prim, { cx, cy, R: R_, rot }).doc
const circle = (d: SigilDoc, cx: number, cy: number, r: number) => addShape(d, 'circle', { cx, cy, r }).doc
const T2 = defaultContext({ wardTier: 2, capacity: 100, precision: 0.03 })
const line = (a: ReturnType<typeof analyze>, id: string) => a.lines.find(l => l.rule === id)

describe('chapter II rules', () => {
  const hexagram = () => poly(poly(emptyDoc(), 'tri', 0, 0, 0.8), 'tri', 0, 0, 0.8, -P / 2)

  it('interstice finds the six small triangles and the inner hexagon of a hexagram', () => {
    const a = analyze(hexagram(), T2)
    const derived = a.cores.filter(c => c.core.kind === 'derived')
    expect(derived.filter(c => c.core.element === 'fire')).toHaveLength(6)
    expect(derived.filter(c => c.core.element === 'water')).toHaveLength(1)
    const t1 = analyze(hexagram(), defaultContext({ capacity: 100, precision: 0.03 }))
    expect(t1.cores.some(c => c.core.kind === 'derived')).toBe(false)
  })

  it('retains existing interstices when an eighth rotated triangle exceeds 160 junctions', () => {
    const ctx = defaultContext({ wardTier: 2, capacity: 100, precision: 0.02 })
    let d = emptyDoc()
    for (let i = 0; i < 7; i++) d = poly(d, 'tri', 0, 0, 1, P / 2 + i * P / 12)
    const seven = analyze(d, ctx)
    d = poly(d, 'tri', 0, 0, 1, P / 2 + 7 * P / 12)
    const eight = analyze(d, ctx)
    expect(seven.features.points.length).toBeLessThan(160)
    expect(eight.features.points.length).toBeGreaterThan(160)
    const derived = (a: ReturnType<typeof analyze>) => a.cores.filter(c => c.core.kind === 'derived').map(c => c.core)
    expect(derived(seven).length).toBeGreaterThan(0)
    expect(line(eight, 'core.interstice')!.count).toBeGreaterThanOrEqual(derived(seven).length)
    for (const core of derived(seven)) {
      expect(derived(eight).some(c => c.sides === core.sides
        && Math.hypot(c.center.x - core.center.x, c.center.y - core.center.y) < 0.002
        && Math.abs(c.circumR! - core.circumR!) < 0.002)).toBe(true)
    }
    expect(eight.output.water).toBeGreaterThan(0)
  })

  it('keeps hexagram interstices when circles add hundreds of unrelated junctions', () => {
    let d = hexagram()
    for (let i = 0; i < 24; i++) d = circle(d, 0.55 * Math.cos(i * P / 12), 0.55 * Math.sin(i * P / 12), 0.27)
    const a = analyze(d, T2)
    expect(a.features.points.length).toBeGreaterThan(160)
    expect(a.cores.filter(c => c.core.kind === 'derived' && c.core.element === 'fire')).toHaveLength(6)
    expect(a.cores.filter(c => c.core.kind === 'derived' && c.core.element === 'water')).toHaveLength(1)
  })

  it('chamber rewards a core alone inside a circle', () => {
    const one = circle(poly(emptyDoc(), 'tri', 0, 0, 0.5), 0, 0, 0.5)
    expect(line(analyze(one, T2), 'st.chamber')?.count).toBe(1)
    const shared = poly(one, 'tri', 0, 0, 0.5, -P / 2)
    expect(line(analyze(shared, T2), 'st.chamber')).toBeUndefined()
  })

  it('chain links a core inscribed in a circle to a core circumscribing it', () => {
    let d = poly(emptyDoc(), 'tri', 0, 0, 0.5)
    d = circle(d, 0, 0, 0.5)
    d = poly(d, 'hex', 0, 0, 0.5 / Math.cos(P / 6), 0)
    const l = line(analyze(d, T2), 'st.chain')
    expect(l?.count).toBe(2)
  })

  it('confluence fuses two cores across a vesica into a fused element', () => {
    let d = circle(emptyDoc(), -0.25, 0, 0.5)
    d = circle(d, 0.25, 0, 0.5)
    d = poly(d, 'tri', -0.45, 0, 0.18)
    d = poly(d, 'square', 0.45, 0, 0.18)
    const a = analyze(d, T2)
    expect(a.output.magma).toBeGreaterThan(0)
    const tier1 = analyze(d, defaultContext({ capacity: 100, precision: 0.03 }))
    expect(tier1.output.magma).toBe(0)
  })

  it('concord counts distinct structure rules', () => {
    let d = poly(emptyDoc(), 'tri', 0, 0, 0.5)
    d = circle(d, 0, 0, 0.5) // circumscribed + chamber
    d = circle(d, 0, 0, 0.25) // incircle
    d = poly(d, 'hex', 0, 0, 0.5 / Math.cos(P / 6), 0) // chain
    const a = analyze(d, T2)
    const l = line(a, 'gl.concord')
    expect(l).toBeDefined()
    expect(l!.value).toBeGreaterThanOrEqual(3)
  })
})

describe('ward, trials and ascension', () => {
  const firstSky = () => R.stars.all().filter(s => (s.sky ?? 'I') === 'I').map(s => s.id)

  it('advances to ward tier II once stars, design quality and mana are in place', () => {
    const g = new Game(newState())
    expect(g.canAdvanceWard()).toBe(false)
    g.state.stars = firstSky().slice(0, BAL.ch2.ward.stars)
    g.state.research.push(...R.research.all().filter(r => r.id.startsWith('r.course.1.')).map(r => r.id))
    let d = poly(emptyDoc(), 'tri', 0, 0, 1)
    d = poly(d, 'tri', 0, 0, 1, -P / 2)
    g.createDesign('x', d)
    g.state.run.manaTotal = new Decimal(BAL.ch2.ward.runMana)
    g.invalidate('stats')
    const reqs = g.wardRequirements()
    expect(reqs.find(r => r.key === 'ward.req.stars')?.ok).toBe(true)
    // Design quality depends on the design; force it for the gate check.
    const orig = g.bestDesignP.bind(g)
    g.bestDesignP = () => Math.max(orig(), BAL.ch2.ward.designP)
    expect(g.canAdvanceWard()).toBe(true)
    expect(g.advanceWard()).toBe(true)
    expect(g.state.ward).toBe(2)
    expect(g.researchVisible('r.fusion')).toBe(true)
  })

  it('trials keep only the best score and reward it logarithmically', () => {
    const g = new Game(newState())
    g.state.ward = 2
    const d = circle(poly(emptyDoc(), 'tri', 0, 0, 0.6), 0, 0, 0.6)
    const r = g.trialCheck('t.single', d)!
    expect(r.issues).toHaveLength(0)
    expect(g.submitTrial('t.single', d)).toBe(true)
    expect(g.submitTrial('t.single', d)).toBe(false)
    expect(g.trialReward('t.single')).toBeGreaterThan(1)
    const two = poly(d, 'tri', 0, 0, 0.3, -P / 2)
    expect(g.trialCheck('t.single', two)!.issues.map(i => i.key)).toContain('trial.issue.cores')
    const circlesOnly = g.trialCheck('t.circles', d)!
    expect(circlesOnly.issues.map(i => i.key)).toContain('trial.issue.prims')
  })

  it('ascension converts a deep run into crown and keeps the crown ring', () => {
    const g = new Game(newState())
    g.state.ward = 2
    g.state.stars = [...firstSky(), ...R.stars.all().filter(s => s.sky === 'II').map(s => s.id), 'c.hand']
    g.state.run.manaTotal = new Decimal(BAL.ch2.ascend.threshold).mul(256)
    g.state.res.stardust = new Decimal(500)
    g.state.research = ['r.square', 'r.d.incircle']
    g.state.researchLv = { 'r.d.incircle': 3 }
    g.invalidate('stats')
    expect(g.canAscend()).toBe(true)
    const preview = g.ascendGain(), gain = g.ascend()
    expect(gain.eq(preview)).toBe(true); expect(gain.gte(4)).toBe(true)
    expect(g.state.res.crown.toNumber()).toBe(gain.toNumber())
    expect(g.state.stars).toEqual([...firstSky(), 'c.hand'])
    expect(g.state.research).toEqual(['r.square', 'r.d.incircle'])
    expect(g.state.ward).toBe(2)
    expect(g.state.res.stardust.toNumber()).toBe(0)
    const back = deserialize(serialize(g.state))
    expect(back.life.crownTotal.toNumber()).toBe(gain.toNumber())
    expect(back.ward).toBe(2)
  })

  it('reforge keeps crown', () => {
    const g = new Game(newState())
    g.state.res.crown = new Decimal(7)
    g.state.run.manaTotal = new Decimal(BAL.reforge.firstThreshold)
    g.state.res.mana = new Decimal(BAL.reforge.firstThreshold)
    expect(g.reforge().toNumber()).toBeGreaterThan(0)
    expect(g.state.res.crown.toNumber()).toBe(7)
  })

  it('the fusion node turns element pairs into fused elements and passes the rest through', () => {
    const def = R.nodes.must('fusion')
    const f = { ...zeroFlow(), fire: 4, water: 1, earth: 2 }
    const env = { stats: { get: () => 1, getD: () => new Decimal(1) } } as unknown as Parameters<typeof def.solve>[2]
    const r = def.solve({ id: 'n', type: 'fusion', x: 0, y: 0, cfg: { recipe: 0 } }, { in: f }, env)
    const out = r.out.out
    expect(out.steam).toBeCloseTo(2 * BAL.ch2.fusionRatio, 9)
    expect(out.fire).toBeCloseTo(3, 9)
    expect(out.water).toBeCloseTo(0, 9)
    expect(out.earth).toBeCloseTo(2, 9)
  })

  it.each(FUSED_ELEMENTS)('applies fused-element stars to newly produced %s with real flow normalization', e => {
    const recipe = FUSED_ELEMENTS.indexOf(e)
    const [a, b] = FUSIONS[e]
    for (const [stars, expected] of [
      [[], 100], [['s2.fused'], 200], [['c.fused'], 300],
      [['s2.fused', 'c.fused'], 600], [['s2.lens'], 150],
      [['s2.lens', 's2.fused', 'c.fused'], 900],
    ] as [string[], number][]) {
      const g = new Game(newState())
      g.state.stars = stars
      g.invalidate('stats')
      const node = { id: 'fusion', type: 'fusion', x: 0, y: 0, cfg: { recipe } }
      const env = g.nodeEnv(node)
      const unit = env.unit.toNumber()
      // Existing product is already boosted upstream and must pass through unchanged.
      const input = { ...zeroFlow(), [a]: 150 / unit, [b]: 100 / unit, [e]: 37 / unit }
      const result = R.nodes.must('fusion').solve(node, { in: input }, env)
      expect(Number(result.info.made) * unit).toBeCloseTo(expected, 9)
      expect(Number(result.out.out[e]) * unit).toBeCloseTo(expected + 37, 9)
      expect(Number(result.out.out[a]) * unit).toBeCloseTo(50, 9)
      expect(result.out.out[b]).toBe(0)

      // A second furnace with no raw ingredients must not multiply existing product.
      const passed = R.nodes.must('fusion').solve(node, { in: { ...zeroFlow(), [e]: result.out.out[e] } }, env)
      expect(passed.info.made).toBe(0)
      expect(passed.out.out[e]).toBeCloseTo(Number(result.out.out[e]), 9)

      const condensed = R.nodes.must('condenser').solve(
        { id: 'condenser', type: 'condenser', x: 0, y: 0 },
        { in: { ...zeroFlow(), [e]: result.out.out[e] } }, env,
      )
      const mana = g.produceUnit('mana').mul(condensed.produce.mana).toNumber()
      expect(mana).toBeCloseTo((expected + 37) * R.resources.must(e).condense!, 8)
    }
  })
})
