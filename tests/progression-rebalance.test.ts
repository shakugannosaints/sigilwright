import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { layeredHexagram } from '../tools/simulator/extreme-designs'
import { R } from '../src/core/registry'
import { analyzeLey, type LeyPoint } from '../src/core/ley/ley'

const wrap = (id: string, x = 0, r = 0.95) => addShape(emptyDoc(), 'sub', { did: +id.slice(1), cx: x, cy: 0, r, rot: 0 }).doc
const advanced = () => {
  const g = new Game()
  g.state.ward = 6
  g.state.research = R.research.all().filter(r => r.branch !== 'deepen').map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.upgrades['a.depth'] = 2
  g.state.upgrades['u.capacity'] = 24
  g.invalidate()
  return g
}

describe('progression feedback contracts', () => {
  it('settles trial-only scoring exactly while full diagnostics still recognize named patterns', () => {
    const g = advanced(), flower = R.named.must('named.flower').sample!()
    const child = g.createDesign('trial child', layeredHexagram(2))
    const docs = [flower, layeredHexagram(3), wrap(child)]
    let found = 0
    for (const t of R.trials.all()) for (const doc of docs) {
      const full = g.trialCheck(t.id, doc)!, score = g.trialCheck(t.id, doc, { scoreOnly: true })!
      found += full.a.named.length
      expect(score.score).toBe(full.score)
      expect(score.issues).toEqual(full.issues)
      expect(score.a.output).toEqual(full.a.output)
      expect(score.a.geometricFour).toBe(full.a.geometricFour)
      expect(score.a.named).toEqual([])
    }
    expect(found).toBeGreaterThan(0)
  })
  it('a parent anchor discounts only the reference ring, never its expanded child body', () => {
    const g = advanced(), child = g.createDesign('child', layeredHexagram(3))
    const doc = addShape(wrap(child), 'segment', { x1: -1, y1: 0, x2: 1, y2: 0 }).doc
    const a = g.analyzeDoc(doc)
    const shape = a.features.active.find(s => s.prim === 'sub')!
    const rawChildLoad = shape.load - 1
    expect(a.load).toBeGreaterThan(rawChildLoad)
    expect(a.lines.find(l => l.rule === 'ld.anchor')?.active).toBe(true)
  })
  it('rotations of a genuinely symmetric nested body merge, while distinct orientations survive', () => {
    const g = advanced(), leaf = g.createDesign('leaf', layeredHexagram(2))
    const nested = g.createDesign('nested', wrap(leaf))
    let doc = wrap(nested, 0, 0.6)
    doc = addShape(doc, 'sub', { did: +nested.slice(1), cx: 0, cy: 0, r: 0.6, rot: Math.PI / 3 }).doc
    expect(g.analyzeDoc(doc).features.active.filter(s => s.prim === 'sub')).toHaveLength(1)
    doc = addShape(doc, 'sub', { did: +nested.slice(1), cx: 0, cy: 0, r: 0.6, rot: Math.PI / 9 }).doc
    expect(g.analyzeDoc(doc).features.active.filter(s => s.prim === 'sub')).toHaveLength(2)
    // A saved equivalent child rotation is an alias too, not a new imported body.
    const variant = wrap(leaf)
    variant.shapes[0].p.rot = Math.PI / 3
    const equivalent = g.createDesign('equivalent nested', variant)
    const refs = addShape(wrap(nested), 'sub', { did: +equivalent.slice(1), cx: 0, cy: 0, r: 0.95, rot: 0 }).doc
    expect(g.analyzeDoc(refs).features.active.filter(s => s.prim === 'sub')).toHaveLength(1)
  })
  it('free ley support saturates and co-located nodes cannot manufacture a configuration', () => {
    const points = (n: number): LeyPoint[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, x: -0.8 + 1.6 * i / (n - 1), y: 0, gen: i === 0 }))
    const line = [{ id: 'l', a: { x: -1, y: 0 }, b: { x: 1, y: 0 } }]
    const ctx = { tol: 0.02, maxLines: 20, tune: (_k: string, fallback: number) => fallback }
    const run = (p: LeyPoint[]) => analyzeLey(p, line, ctx, R.leyRules.all(), R.leyNamed.all())
    expect(run(points(64)).mul.p0).toBeLessThan(run(points(5)).mul.p0)
    const coincident = points(64).map(p => ({ ...p, x: 0 }))
    expect(run(coincident).model.active).toHaveLength(0)
    expect(run(coincident).mul.p0).toBe(1)
    const spread = points(3), colocated = [...spread, { ...spread[0], id: 'copy', gen: true }]
    expect(run(colocated).mul.copy).toBe(run(colocated).mul.p0)
    expect(run(colocated).mul.copy).toBeLessThan(run(spread).mul.p0)
  })
  it('scalar child quality survives unrelated edits and refreshes when the real child changes', () => {
    const g = advanced()
    const child = g.createDesign('child', layeredHexagram(2))
    const parent = g.createDesign('parent', wrap(child))
    const unrelated = g.createDesign('other', emptyDoc())
    const before = g.designQuality(parent)
    const analysis = vi.spyOn(g, 'analysisFor')
    g.saveDesign(unrelated, layeredHexagram(1))
    expect(g.designQuality(parent)).toBe(before)
    expect(analysis).not.toHaveBeenCalled()
    g.saveDesign(child, layeredHexagram(3))
    const after = g.designQuality(parent)
    expect(analysis).toHaveBeenCalledWith(parent)
    expect(after).toBeCloseTo(g.analyzeDoc(g.state.designs[parent].doc).total, 10)
    expect(after).not.toBe(before)
  })
  it('unchanged trial submissions and economic upgrades never improve the geometric record', () => {
    const g = advanced(), id = g.createDesign('leaf', layeredHexagram(3)), d = wrap(id)
    expect(g.submitTrial('t.nest', d)).toBe(true)
    const record = g.state.trials['t.nest']
    for (let i = 0; i < 100; i++) expect(g.submitTrial('t.nest', d)).toBe(false)
    g.state.upgrades['a.eff'] = 12
    g.state.upgrades['f.fire'] = 1000
    g.state.research.push('r.d.sub'); g.state.researchLv['r.d.sub'] = 8
    g.invalidate()
    expect(g.trialCheck('t.nest', d)!.score).toBe(record)
    expect(g.trialReward('t.nest', 1e300)).toBeLessThanOrEqual(3)
  })

  it('content aliases merge at the same transform while separate placements stay distinct', () => {
    const g = advanced(), a = g.createDesign('a', layeredHexagram(2)), b = g.createDesign('b', layeredHexagram(2))
    const one = g.analyzeDoc(wrap(a, 0, 0.3))
    const same = addShape(wrap(a, 0, 0.3), 'sub', { did: +b.slice(1), cx: 0, cy: 0, r: 0.3, rot: 0 }).doc
    expect(g.analyzeDoc(same).total).toBeCloseTo(one.total, 10)
    const periodic = { ...same, shapes: same.shapes.map((s,i) => i ? { ...s, p: { ...s.p, rot: Math.PI / 3 } } : s) }
    expect(g.analyzeDoc(periodic).total).toBeCloseTo(one.total, 10)
    const apart = addShape(wrap(a, -0.35, 0.3), 'sub', { did: +b.slice(1), cx: 0.35, cy: 0, r: 0.3, rot: 0 }).doc
    expect(g.analyzeDoc(apart).cores.length).toBe(one.cores.length * 2)
  })

  it('empty nesting loses yield, retains expanded complexity, and applies efficiency once', () => {
    const g = advanced(), leaf = g.createDesign('leaf', layeredHexagram(2))
    const one = g.createDesign('shell', wrap(leaf))
    const before = g.analyzeDoc(wrap(one)).total
    const first = g.analysisFor(one)!
    expect(before).toBeLessThan(first.total)
    expect(g.analyzeDoc(wrap(one)).expandedLoad).toBeGreaterThan(first.expandedLoad)
    g.state.upgrades['a.eff'] = 12; g.invalidate()
    expect(g.analyzeDoc(wrap(one)).total / before).toBeCloseTo(1.96, 8)
    expect(g.analyzeDoc(wrap(leaf, 0, 0.2)).load).toBe(g.analyzeDoc(wrap(leaf, 0, 0.9)).load)
  })

  it('keeps fixed trial scores across unrelated library edits and refreshes actual children', () => {
    const g = advanced(), leaf = g.createDesign('leaf', layeredHexagram(1)), doc = wrap(leaf)
    let calls = 0
    const check = g.trialCheck.bind(g)
    g.trialCheck = (...args) => { calls++; return check(...args) }
    expect(g.submitTrial('t.nest', doc)).toBe(true)
    expect(calls).toBe(1)
    g.createDesign('unrelated', layeredHexagram(2))
    g.state.research.push('r.course.3.1'); g.invalidate()
    expect(g.submitTrial('t.nest', doc)).toBe(false)
    expect(calls).toBe(1)
    g.saveDesign(leaf, layeredHexagram(2))
    g.submitTrial('t.nest', doc)
    expect(calls).toBe(2)
  })

  it('a real matching frame still rewards imported geometry', () => {
    const g = advanced(), leaf = g.createDesign('leaf', layeredHexagram(1))
    const r = 0.96 / Math.SQRT2, bare = g.analyzeDoc(wrap(leaf, 0, r))
    let frame = addShape(wrap(leaf, 0, r), 'tri', { cx: 0, cy: 0, R: 0.96, rot: Math.PI / 2 }).doc
    frame = addShape(frame, 'tri', { cx: 0, cy: 0, R: 0.96, rot: Math.PI / 2 + Math.PI / 3 }).doc
    frame = addShape(frame, 'circle', { cx: 0, cy: 0, r: 0.96 }).doc
    const composed = g.analyzeDoc(frame)
    const imported = (a: typeof bare) => a.cores.filter(c => c.core.kind === 'sub').reduce((n,c)=>n+c.value,0)
    expect(composed.lines.find(l => l.rule === 'st.nest')?.active).toBe(true)
    expect(imported(composed)).toBeGreaterThan(imported(bare))
    expect(composed.total).toBeGreaterThan(bare.total)
  })

  it('an unrelated curve does not qualify a generator for unity or curve crowns', () => {
    const g = advanced()
    let d: SigilDoc = layeredHexagram(2)
    d = addShape(d, 'rose', { cx: 0.7, cy: 0.7, R: 0.05, n: 3, rot: 0 }).doc
    g.createDesign('decorative curve', d)
    expect(g.bestCurveP()).toBe(0)
    expect(g.crownCurveFactor()).toBe(1)
    g.bestCurveP = () => 1e100
    expect(g.crownCurveFactor()).toBeLessThanOrEqual(2)
  })

  it('real curve structures qualify, while locked tools cannot set trial records', () => {
    const g = advanced()
    g.createDesign('Reuleaux', R.named.must('named.reuleaux').sample!())
    expect(g.bestCurveP()).toBeGreaterThanOrEqual(1)
    expect(g.unityDesignOk()).toBe(true)
    const locked = new Game(); locked.state.ward = 2; locked.invalidate()
    const d = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: 0.6, rot: 0 }).doc
    expect(locked.trialCheck('t.light', d)!.issues.some(i => i.key === 'trial.issue.locked')).toBe(true)
    expect(locked.submitTrial('t.light', d)).toBe(false)
  })

  it('ordinary amplifier geometry preserves its original multiplier and throughput', () => {
    const d = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.8 }).doc
    const a = analyze(d, defaultContext({ wardTier: 6 }))
    expect(a.kind).toBe('amplifier')
    expect(a.m).toBeCloseTo(1.72, 8)
    expect(a.T).toBe(2)
  })
})
