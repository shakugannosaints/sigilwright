import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { subInfoFromAnalysis } from '../src/core/sigil/sub-contract'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'

const TAU = Math.PI * 2
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.98, rot: 0 }).doc
const embed = (doc: SigilDoc, did: number, r = 0.95, cx = 0, cy = 0, rot = 0) =>
  addShape(doc, 'sub', { did, cx, cy, r, rot }).doc
const ctx = defaultContext({ wardTier: 3, precision: 0.03, capacity: 200, symCap: 24 })
const info = (q: number) => {
  const child = subInfoFromAnalysis(analyze(triangle(), ctx))!
  return { ...child, total: q, output: { ...child.output, fire: q } }
}
const imported = (a: ReturnType<typeof analyze>) => a.cores.filter(c => c.core.kind === 'sub').reduce((sum, c) => sum + c.value * a.eta, 0)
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

describe('sub-sigil reward and production budgets', () => {
  it('applies same-order nesting once and keeps parent global rewards on local cores', () => {
    const doc = embed(triangle(), 1, 0.5, 0, 0, 0.137)
    for (const rotationK of [0.2, 1, 100]) {
      const a = analyze(doc, { ...ctx, sub: () => info(10), tune: (key, base) => key === 'gl.rotation.k' ? rotationK : base })
      expect(a.symmetry.n).toBe(3)
      expect(imported(a)).toBeCloseTo(10 * 0.5 ** 2 * 1.5, 10)
      const local = a.cores.filter(c => c.core.kind !== 'sub').reduce((sum, c) => sum + c.value, 0)
      expect(a.total).toBeCloseTo(imported(a) + local * (1 + 2 * rotationK), 10)
    }
  })

  it('budgets a complete orbit per instance and rejects a broken orbit', () => {
    let doc = triangle()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, 1, 0.15, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), angle)
    }
    const context = { ...ctx, sub: () => info(10) }
    const complete = analyze(doc, context)
    expect(complete.lines.find(l => l.rule === 'st.nest')?.count).toBe(3)
    expect(imported(complete)).toBeCloseTo(3 * 10 * 0.15 ** 2 * 1.5, 10)
    const broken = analyze({ ...doc, shapes: doc.shapes.map((s, i) => i === 3 ? { ...s, p: { ...s.p, rot: s.p.rot + 0.2 } } : s) }, context)
    expect(broken.lines.find(l => l.rule === 'st.nest')).toBeUndefined()
    expect(imported(broken)).toBeCloseTo(3 * 10 * 0.15 ** 2, 10)
  })

  it('requires every member to have the matching order even when geometry is within tolerance', () => {
    let doc = triangle()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, i + 1, 0.15, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), angle)
    }
    const child = info(10)
    const a = analyze(doc, { ...ctx, sub: did => did === 3 ? { ...child, sym: 1 } : child })
    expect(a.lines.find(l => l.rule === 'st.nest')).toBeUndefined()
    expect(imported(a)).toBeCloseTo(3 * 10 * 0.15 ** 2, 10)
  })

  it('keeps compressed imports below the uncompressed budget throughout the quality domain', () => {
    for (const q of [0.01, 99.9, 100, 100.1, 1e3, 1e12, 1e100]) {
      const a = analyze(embed(triangle(), 1), { ...ctx, sub: () => info(q) })
      const compressed = q <= 100 ? q : 100 * (1 + Math.log(q / 100))
      const expected = 0.95 ** 2 * 1.5 * compressed
      expect(imported(a)).toBeCloseTo(expected, 8)
      expect(imported(a)).toBeLessThanOrEqual(0.95 ** 2 * 1.5 * q * (1 + 1e-12))
      expect(Number.isFinite(a.total)).toBe(true)
    }
  })

  it('preserves the previous legal centred frame chain and limits empty-shell growth', () => {
    const g = advanced(), leaf = g.createDesign('leaf', triangle())
    g.ctx().tune = (_key, fallback) => fallback
    let framed = leaf, empty = leaf
    const expected = [0.4428816, 0.787710966, 1.2545237202225]
    const leafP = g.analysisFor(leaf)!.total
    for (let i = 0; i < 3; i++) {
      framed = g.createDesign(`frame-${i}`, embed(triangle(), +framed.slice(1)))
      empty = g.createDesign(`empty-${i}`, embed(emptyDoc(), +empty.slice(1)))
      expect(g.analysisFor(framed)!.total).toBeCloseTo(expected[i], 10)
      expect(g.analysisFor(empty)!.total).toBeCloseTo(leafP * 0.95 ** (2 * (i + 1)), 10)
      expect(g.analysisFor(empty)!.lines.find(l => l.rule === 'st.nest')).toBeUndefined()
    }
    // Geometry and delivery now share the economic depth, rather than silently
    // stopping geometry at the older star-depth budget.
    for (let i = 3; i < g.economicSubDepth(); i++) empty = g.createDesign(`empty-${i}`, embed(emptyDoc(), +empty.slice(1)))
    expect(g.analyzeDoc(embed(emptyDoc(), +empty.slice(1))).total).toBe(0)
  })

  it('merges identical placements even when cyclic or missing children block body matching', () => {
    const g = advanced(), cycle = g.createDesign('cycle', triangle())
    const did = +cycle.slice(1)
    g.saveDesign(cycle, embed(triangle(), did, 0.35))
    for (const child of [did, 999999]) {
      const one = g.analyzeDoc(embed(triangle(), child, 0.35))
      const copies = g.analyzeDoc(embed(embed(triangle(), child, 0.35), child, 0.35))
      expect(copies.features.active.filter(s => s.prim === 'sub')).toHaveLength(1)
      expect(copies.total).toBeCloseTo(one.total, 10)
      expect(copies.expandedLoad).toBeCloseTo(one.expandedLoad, 10)
    }
  })

  it('applies efficiency once across deep imports and uses logarithmic resonance in real mana production', () => {
    const g = advanced(), leaf = g.createDesign('leaf', triangle())
    const middle = g.createDesign('middle', embed(triangle(), +leaf.slice(1)))
    const top = g.createDesign('top', embed(triangle(), +middle.slice(1)))
    const before = g.analysisFor(top)!
    const beforeImport = imported(before)
    g.state.upgrades['a.eff'] = 12
    g.state.upgrades['a.k'] = R.upgrades.must('a.k').max!
    g.state.blueprint = {
      nodes: [{ id: 'source', type: 'sigil', design: top, x: 0, y: 0 }, { id: 'sink', type: 'condenser', x: 1, y: 0 }],
      links: [{ id: 'fire', from: 'source', fromPort: 'fire', to: 'sink', toPort: 'in' }],
    }
    g.invalidate()
    const after = g.analysisFor(top)!
    expect(imported(after) / beforeImport).toBeCloseTo(1.96, 10)
    const economic = g.productionShape(top)!.economy!
    const boost = economic.geometricFour.div(10).add(1).log2().mul(g.stats.get('k') - 1).add(1)
    const expected = g.stats.getD('output.mul').mul(g.stats.getD('fire.mul')).mul(g.stats.getD('condense.mul')).mul(economic.output.fire).mul(boost)
    expect(g.rate('mana').div(expected).toNumber()).toBeCloseTo(1, 10)
  })
})
