import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { designIdentities, subInfoFromAnalysis } from '../src/core/sigil/sub-contract'
import { nestFrameRotationOrder } from '../src/core/sigil/symmetry-policy'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'

const TAU = Math.PI * 2
const tri = (doc = emptyDoc(), rot = 0, r = 0.8) => addShape(doc, 'tri', { cx: 0, cy: 0, R: r, rot }).doc
const embed = (doc: SigilDoc, id: string, cx = 0, cy = 0, r = 0.35, rot = 0) =>
  addShape(doc, 'sub', { did: +id.slice(1), cx, cy, r, rot }).doc
const ctx = defaultContext({ wardTier: 3, capacity: 200, precision: 0.03, symCap: 24 })
const line = (a: ReturnType<typeof analyze>, id: string) => a.lines.find(l => l.rule === id)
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

describe('recursive symmetry and independent nesting frames', () => {
  it('includes child orientation and unresolved references in global symmetry', () => {
    const child = subInfoFromAnalysis(analyze(tri(), ctx))!
    const doc = embed(tri(), 'd1', 0, 0, 0.35, 0.371)
    const valid = analyze(doc, { ...ctx, sub: did => did === 1 ? child : null })
    expect(valid.symmetry.n).toBe(3)
    expect(valid.symmetry.mirror).toBe(false)
    expect(line(valid, 'gl.rotation')?.highlight).toEqual(['s1', 's2'])

    // Without embedded cores, reference orientation still participates in global tests.
    const missing = analyze(doc, { ...ctx, sub: () => null })
    expect(missing.symmetry.n).toBe(1)
    expect(missing.symmetry.mirror).toBe(false)
  })

  it('preserves true symmetry across empty shells and rewards a real matching frame', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    const shell = g.createDesign('shell', embed(emptyDoc(), leaf))
    expect(g.ctx().subSymmetry!(+shell.slice(1))).toBe(3)
    expect(g.ctx().sub!(+shell.slice(1))?.sym).toBe(3)
    expect(line(g.analyzeDoc(embed(tri(), leaf)), 'st.nest')?.count).toBe(1)
    expect(line(g.analyzeDoc(embed(tri(), shell)), 'st.nest')?.count).toBe(1)
    expect(line(g.analysisFor(shell)!, 'st.nest')).toBeUndefined()
  })

  it('recognises periodic reference orientation and complete off-centre orbits', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    let doc = tri()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, leaf, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0.16, angle)
    }
    const id = g.createDesign('orbit', doc), a = g.analysisFor(id)!
    expect(g.ctx().subSymmetry!(+id.slice(1))).toBe(3)
    expect(a.symmetry.n).toBe(3)
    expect(nestFrameRotationOrder(a.features)).toBe(3)
    expect(line(a, 'st.nest')?.count).toBe(3)
  })

  it('caps rewards without changing child geometry or nesting eligibility', () => {
    const frame = tri(tri(), Math.PI / 3)
    let childDoc = emptyDoc()
    for (let i = 0; i < 4; i++) childDoc = tri(childDoc, i * Math.PI / 6, 0.7)
    expect(designIdentities({ d1: { doc: childDoc } }).rotationOrder(1)).toBe(12)
    const run = (symCap: number) => {
      const capped = { ...ctx, symCap }, child = analyze(childDoc, capped)
      return analyze(embed(frame, 'd1'), { ...capped, sub: () => subInfoFromAnalysis(child) })
    }
    const before = run(6), after = run(12)
    expect(before.symmetry.n).toBe(6)
    expect(after.symmetry.n).toBe(6)
    expect(line(before, 'st.nest')).toBeUndefined()
    expect(line(after, 'st.nest')).toBeUndefined()
    const runMatching = (symCap: number) => {
      const capped = { ...ctx, symCap }, child = analyze(childDoc, capped)
      expect(child.symmetry.n).toBe(12)
      return analyze(embed(childDoc, 'd1'), { ...capped, sub: () => subInfoFromAnalysis(child) })
    }
    const low = runMatching(6), high = runMatching(12)
    expect(line(low, 'st.nest')?.count).toBeGreaterThan(0)
    expect(line(high, 'st.nest')?.count).toBe(line(low, 'st.nest')?.count)
    expect(line(low, 'gl.rotation')?.mul).toBe(2)
    expect(line(high, 'gl.rotation')?.mul).toBeCloseTo(3.2)
  })

  it('exports actual geometry independently of whether the reward rule is mastered', () => {
    const doc = tri(), index = designIdentities({ d1: { doc } })
    const unknown = { ...ctx, ruleState: (id: string) => id === 'gl.rotation' ? 'unknown' as const : 'mastered' as const }
    const child = analyze(doc, unknown), info = subInfoFromAnalysis(child)!
    expect(index.rotationOrder(1)).toBe(3)
    expect(info.sym).toBe(3)
    expect(line(child, 'gl.rotation')?.value).toBe(3)
    expect(line(child, 'gl.rotation')?.active).toBe(false)
    expect(line(analyze(embed(tri(), 'd1'), { ...ctx, sub: () => info }), 'st.nest')?.count).toBe(1)
    expect(subInfoFromAnalysis(analyze(emptyDoc(), ctx))).toBeNull()
  })

  it('requires a local core for nesting, even when the remaining circles have symmetry', () => {
    const child = subInfoFromAnalysis(analyze(tri(), ctx))!
    const bare = embed(emptyDoc(), 'd1')
    const circle = addShape(bare, 'circle', { cx: 0, cy: 0, r: 0.8 }).doc
    for (const doc of [bare, circle]) expect(line(analyze(doc, { ...ctx, sub: () => child }), 'st.nest')).toBeUndefined()
  })

  it('keeps the frame centre tolerance independent of global shape selection', () => {
    const child = subInfoFromAnalysis(analyze(tri(), ctx))!
    const run = (cx: number) => analyze(embed(tri(), 'd1', cx), { ...ctx, sub: () => child })
    expect(line(run(0.0009), 'st.nest')?.count).toBe(1)
    expect(line(run(0.0011), 'st.nest')).toBeUndefined()
    expect(run(0.0011).symmetry.n).toBe(3)
  })

  it('canonicalises content aliases and periodic orientations without merging distinct placements', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri()), alias = g.createDesign('alias', tri())
    const index = designIdentities(g.state.designs)
    expect(index.identity(+leaf.slice(1))).toBe(index.identity(+alias.slice(1)))
    const periodic = embed(embed(tri(), leaf), alias, 0, 0, 0.35, TAU / 3)
    const distinct = embed(embed(tri(), leaf), alias, 0, 0, 0.35, Math.PI / 9)
    const count = (doc: SigilDoc) => g.analyzeDoc(doc).features.active.filter(s => s.prim === 'sub').length
    expect(count(periodic)).toBe(1)
    expect(count(distinct)).toBe(2)
  })

  it('keeps identity definitions separate from active geometry and ignores guides', () => {
    const square = { cx: 1.5, cy: 0, R: 0.4, rot: 0 }
    const outside = addShape(tri(), 'square', square).doc
    const guide = addShape(tri(), 'square', square, { guide: true }).doc
    const index = designIdentities({ d1: { doc: outside }, d2: { doc: guide } })
    expect(analyze(outside, ctx).symmetry.n).toBe(3)
    expect(index.rotationOrder(1)).toBe(1)
    expect(index.rotationOrder(2)).toBe(3)
  })

  it('does not let a child lower a six-fold frame into a self-fulfilling match', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    const a = g.analyzeDoc(embed(tri(tri(), Math.PI / 3), leaf))
    expect(a.symmetry.n).toBe(3)
    expect(nestFrameRotationOrder(a.features)).toBe(6)
    expect(line(a, 'st.nest')).toBeUndefined()
  })

  it('keeps nesting rewards local when another centred child breaks global symmetry', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    const pent = g.createDesign('pent', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: 0.8, rot: 0 }).doc)
    const a = g.analyzeDoc(embed(embed(tri(), leaf), pent, 0, 0, 0.2))
    expect(a.symmetry.n).toBe(1)
    expect(line(a, 'st.nest')?.count).toBe(1)
    expect(a.cores.filter(c => c.core.kind === 'sub' && c.core.element === 'aether')[0].muls).toEqual([])
  })

  it('gives placement symmetry to a rotated orbit of asymmetric children without granting nesting', () => {
    const g = advanced()
    const leaf = g.createDesign('asymmetric', addShape(emptyDoc(), 'tri', { cx: 0.2, cy: 0, R: 0.6, rot: 0 }).doc)
    expect(g.ctx().sub!(+leaf.slice(1))?.sym).toBe(1)
    let doc = tri()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, leaf, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0.16, angle)
    }
    const a = g.analyzeDoc(doc)
    expect(a.symmetry.n).toBe(3)
    expect(line(a, 'st.nest')).toBeUndefined()
  })

  it('rejects isolated or incorrectly oriented off-centre references', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    const single = g.analyzeDoc(embed(tri(), leaf, 0.5, 0, 0.16))
    expect(single.symmetry.n).toBe(1)
    expect(line(single, 'st.nest')).toBeUndefined()
    let doc = tri()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, leaf, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0.16, angle + (i === 2 ? 0.2 : 0))
    }
    const a = g.analyzeDoc(doc)
    expect(a.symmetry.n).toBe(1)
    expect(line(a, 'st.nest')).toBeUndefined()
  })

  it('rewards a complete orbit once even when a stray child spoils overall symmetry', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    let doc = tri()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, leaf, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0.16, angle)
    }
    doc = embed(doc, leaf, 0.3, 0, 0.14)
    const a = g.analyzeDoc(doc)
    expect(a.symmetry.n).toBe(1)
    expect(line(a, 'st.nest')?.count).toBe(3)
    expect(a.cores.filter(c => c.core.kind === 'sub').every(c => c.muls.filter(m => m.rule === 'st.nest').length <= 1)).toBe(true)
  })

  it('keeps chiral children chiral through nested references', () => {
    const g = advanced(), leaf = g.createDesign('chiral', tri(tri(), 0.27, 0.3))
    const shell = g.createDesign('shell', embed(emptyDoc(), leaf))
    const a = g.analyzeDoc(embed(tri(), shell))
    expect(a.symmetry.n).toBe(3)
    expect(a.symmetry.mirror).toBe(false)
    expect(line(a, 'gl.mirror')).toBeUndefined()
  })

  it('recognises mirror pairs with different saved child contents', () => {
    const g = advanced(), doc = tri(tri(), 0.27, 0.3)
    const mirrored = { ...doc, shapes: doc.shapes.map(s => ({ ...s, p: { ...s.p, rot: Math.PI - s.p.rot } })) }
    const left = g.createDesign('left', doc), right = g.createDesign('right', mirrored)
    const a = g.analyzeDoc(embed(embed(emptyDoc(), left, -0.4, 0, 0.25), right, 0.4, 0, 0.25))
    expect(a.symmetry.mirror).toBe(true)
    expect(a.symmetry.axis).toBeCloseTo(Math.PI / 2)
  })

  it('merges identical effective child geometry despite inactive decorations', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    const marked = g.createDesign('marked', addShape(tri(), 'square', { cx: 1.5, cy: 0, R: 0.4, rot: 0 }).doc)
    const a = g.analyzeDoc(embed(embed(emptyDoc(), leaf), marked, 0, 0, 0.35, TAU / 3))
    expect(a.features.active.filter(s => s.prim === 'sub')).toHaveLength(1)
    expect(a.total).toBeCloseTo(g.analyzeDoc(embed(emptyDoc(), leaf)).total, 12)
  })

  it('recognises high finite orders beyond the old identity search limit', () => {
    let doc = emptyDoc()
    for (let i = 0; i < 16; i++) doc = tri(doc, i * TAU / 48, 0.7)
    const a = analyze(doc, { ...ctx, symCap: 6 })
    expect(a.symmetry.n).toBe(48)
    expect(line(a, 'gl.rotation')?.mul).toBe(2)
  })
})
