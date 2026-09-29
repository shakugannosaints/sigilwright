import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape, applyConstruct } from '../src/core/sigil/ops'
import { findResonance, RESONANCE_TOL } from '../src/core/sigil/resonance'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { BAL } from '../src/content/economy/balance'

const P = Math.PI
const tri = (d: SigilDoc, R_ = 1, rot = P / 2) => addShape(d, 'tri', { cx: 0, cy: 0, R: R_, rot })
const circle = (d: SigilDoc, cx: number, cy: number, r: number) => addShape(d, 'circle', { cx, cy, r }).doc
const fresh = () => new Game(newState())

describe('explore rules', () => {
  it('take effect the moment a design shows them', () => {
    const g = fresh()
    const t = tri(emptyDoc())
    const doc = applyConstruct(t.doc, t.id, 'incircle').doc
    const before = g.analyzeDoc(doc)
    expect(before.unknown).toContain('st.incircle')
    g.notice(before)
    expect(g.state.rules['st.incircle']).toBe('mastered')
    const after = g.analyzeDoc(doc)
    expect(after.output.fire).toBeCloseTo(before.output.fire * BAL.rules.incircle.base, 6)
  })
})

describe('techniques', () => {
  it('four circles in 90° steps teach rotation copies', () => {
    const g = fresh()
    let d = emptyDoc()
    for (let i = 0; i < 4; i++) d = circle(d, 0.5 * Math.cos(P / 2 + (i * P) / 2), 0.5 * Math.sin(P / 2 + (i * P) / 2), 0.2)
    expect(g.isUnlocked('construct', 'rotate')).toBe(false)
    g.notice(g.analyzeDoc(d))
    expect(g.hasTechnique('t.rotate')).toBe(true)
    expect(g.isUnlocked('construct', 'rotate')).toBe(true)
  })
  it('a mirrored pair teaches mirroring; a self-symmetric shape alone does not count', () => {
    const g = fresh()
    g.notice(g.analyzeDoc(tri(emptyDoc()).doc))
    expect(g.hasTechnique('t.mirror')).toBe(false)
    let d = circle(emptyDoc(), -0.4, 0.2, 0.15)
    d = circle(d, 0.4, 0.2, 0.15)
    g.notice(g.analyzeDoc(d))
    expect(g.hasTechnique('t.mirror')).toBe(true)
  })
  it('two rings around a figure teach concentric rings', () => {
    const g = fresh()
    let d = tri(emptyDoc(), 0.5).doc
    d = circle(d, 0, 0, 0.6)
    expect((g.notice(g.analyzeDoc(d)), g.hasTechnique('t.ring'))).toBe(false)
    d = circle(d, 0, 0, 0.7)
    g.notice(g.analyzeDoc(d))
    expect(g.hasTechnique('t.ring')).toBe(true)
  })
  it('the compass figure teaches the orbit', () => {
    const g = fresh()
    const r = 0.3
    let d = circle(emptyDoc(), 0, 0, r)
    for (let i = 0; i < 6; i++) d = circle(d, r * Math.cos(P / 2 + (i * P) / 3), r * Math.sin(P / 2 + (i * P) / 3), r)
    g.notice(g.analyzeDoc(d))
    expect(g.hasTechnique('t.orbit')).toBe(true)
  })
  it('the symmetric brush follows rotation and mirroring', () => {
    const g = fresh()
    let d = emptyDoc()
    for (let i = 0; i < 4; i++) d = circle(d, 0.5 * Math.cos(P / 2 + (i * P) / 2), 0.5 * Math.sin(P / 2 + (i * P) / 2), 0.2)
    g.notice(g.analyzeDoc(d))
    // rotation and mirror are learned from this figure; the brush chains in the same pass
    expect(g.hasTechnique('t.rotate')).toBe(true)
    expect(g.hasTechnique('t.mirror')).toBe(true)
    expect(g.hasTechnique('t.symbrush')).toBe(true)
    expect(g.isUnlocked('tool', 'symbrush')).toBe(true)
  })
})

describe('deepening research', () => {
  it('raises a rule by `per` each level with growing cost', () => {
    const g = fresh()
    g.state.rules['st.incircle'] = 'mastered'
    const id = 'r.d.incircle'
    expect(g.researchVisible(id)).toBe(true)
    const c0 = g.researchCost(id).insight.toNumber()
    g.state.res.insight = g.state.res.insight.add(1e9)
    expect(g.research(id)).toBe(true)
    expect(g.researchLevel(id)).toBe(1)
    expect(g.researchCost(id).insight.toNumber()).toBeCloseTo(c0 * BAL.deepen.incircle.growth, 6)
    const t = tri(emptyDoc())
    const doc = applyConstruct(t.doc, t.id, 'incircle').doc
    expect(g.analyzeDoc(doc).output.fire).toBeCloseTo(0.84 * (BAL.rules.incircle.base + BAL.rules.incircle.per), 6)
    while (g.researchReady(id)) g.research(id)
    expect(g.researchLevel(id)).toBe(BAL.deepen.incircle.levels)
    expect(g.researchMaxed(id)).toBe(true)
  })
  it('stays hidden until its rule is discovered', () => {
    const g = fresh()
    expect(g.researchVisible('r.d.vesica')).toBe(false)
    expect(g.researchVisible('r.d.rotation')).toBe(true)
  })
})

describe('resonance signs', () => {
  const apothem = 0.5 // triangle with circumradius 1
  const withCircle = (r: number) => circle(tri(emptyDoc()).doc, 0, 0, r)
  const hints = (g: Game, d: SigilDoc) => findResonance(d, g.ctx(), g.analyzeDoc(d))
  it('reports a near incircle with its deviation', () => {
    const g = fresh()
    const h = hints(g, withCircle(apothem + 0.012))
    expect(h.map(x => x.id)).toContain('st.incircle')
    const inc = h.find(x => x.id === 'st.incircle')!
    expect(inc.deviation).toBeGreaterThanOrEqual(0.012 * 0.9)
    expect(inc.deviation).toBeLessThanOrEqual(0.012 * 1.6)
  })
  it('clears once the rule is discovered, even with a near-duplicate circle left behind', () => {
    const g = fresh()
    let d = withCircle(apothem + 0.012)
    d = circle(d, 0, 0, apothem)
    g.notice(g.analyzeDoc(d))
    expect(g.state.rules['st.incircle']).toBe('mastered')
    expect(hints(g, d)).toEqual([])
  })
  it('stays quiet beyond the tolerance and once the relation is exact', () => {
    const g = fresh()
    expect(hints(g, withCircle(apothem + RESONANCE_TOL * 2)).map(x => x.id)).not.toContain('st.incircle')
    expect(hints(g, withCircle(apothem)).map(x => x.id)).not.toContain('st.incircle')
  })
})

describe('save migration 1 → 2', () => {
  it('turns tool research into techniques, refunds removed entries and upgrades', () => {
    const s = newState()
    const j = JSON.parse(serialize(s))
    j.schema = 1
    j.research = ['r.square', 'r.rotcopy', 'r.vesica']
    j.rules = { ...j.rules, 'st.vesica': 'aware', 'st.echo': 'aware' }
    j.upgrades = { 'u.dial': 2, 'u.ink': 3 }
    delete j.techniques
    delete j.researchLv
    const m = deserialize(JSON.stringify(j))
    expect(m.research).toEqual(['r.square'])
    expect(m.techniques).toContain('t.rotate')
    expect(m.rules['st.vesica']).toBe('mastered')
    expect(m.rules['st.echo']).toBe('mastered')
    expect(m.upgrades['u.dial']).toBeUndefined()
    expect(m.upgrades['u.ink']).toBe(3)
    expect(m.res.insight.toNumber()).toBe(150 + 8000)
    expect(m.res.mana.toNumber()).toBe(300 + 2250)
    expect(m.researchLv).toEqual({})
  })
  it('registers every technique target', () => {
    for (const t of R.techniques.all()) for (const c of t.grants.constructs ?? []) expect(R.constructs.get(c)?.unlock).toBe(t.id)
  })
})
