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

// Characterise existing behaviour, including scope differences. Changing these results
// is a gameplay decision, not part of moving symmetry policies out of their callers.
describe('symmetry policy compatibility', () => {
  it('excludes all references from global rewards once any embedded core resolves', () => {
    const child = subInfoFromAnalysis(analyze(tri(), ctx))!
    const doc = embed(embed(tri(), 'd1', 0, 0, 0.35, 0.371), 'd999', 0.5, 0, 0.16)
    const valid = analyze(doc, { ...ctx, sub: did => did === 1 ? child : null })
    expect(valid.symmetry.n).toBe(3)
    expect(valid.symmetry.mirror).toBe(true)
    expect(line(valid, 'gl.rotation')?.highlight).toEqual(['s1', 's2', 's3'])

    // Without embedded cores, reference orientation still participates in global tests.
    const missing = analyze(doc, { ...ctx, sub: () => null })
    expect(missing.symmetry.n).toBe(1)
    expect(missing.symmetry.mirror).toBe(false)
  })

  it('keeps shell identity symmetry separate from the order exported to a parent', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    const shell = g.createDesign('shell', embed(emptyDoc(), leaf))
    expect(g.ctx().subSymmetry!(+shell.slice(1))).toBe(3)
    expect(g.ctx().sub!(+shell.slice(1))?.sym).toBe(1)
    expect(line(g.analyzeDoc(embed(tri(), leaf)), 'st.nest')?.count).toBe(1)
    expect(line(g.analyzeDoc(embed(tri(), shell)), 'st.nest')).toBeUndefined()
  })

  it('preserves full-turn reference comparison in an off-centre nesting frame', () => {
    const g = advanced(), leaf = g.createDesign('leaf', tri())
    let doc = tri()
    for (let i = 0; i < 3; i++) {
      const angle = i * TAU / 3
      doc = embed(doc, leaf, 0.5 * Math.cos(angle), 0.5 * Math.sin(angle), 0.16, angle)
    }
    const id = g.createDesign('orbit', doc), a = g.analysisFor(id)!
    expect(g.ctx().subSymmetry!(+id.slice(1))).toBe(3)
    expect(a.symmetry.n).toBe(3)
    expect(nestFrameRotationOrder(a.features, g.ctx().symCap)).toBe(1)
    expect(line(a, 'st.nest')).toBeUndefined()
  })

  it('retains the reward cap in child exports and existing nesting eligibility', () => {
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
    expect(line(before, 'st.nest')?.count).toBeGreaterThan(0)
    expect(line(after, 'st.nest')).toBeUndefined()
  })

  it('exports mastered rule results without substituting the identity rotation order', () => {
    const doc = tri(), index = designIdentities({ d1: { doc } })
    const unknown = { ...ctx, ruleState: (id: string) => id === 'gl.rotation' ? 'unknown' as const : 'mastered' as const }
    const child = analyze(doc, unknown), info = subInfoFromAnalysis(child)!
    expect(index.rotationOrder(1)).toBe(3)
    expect(info.sym).toBe(1)
    expect(line(child, 'gl.rotation')?.value).toBe(3)
    expect(line(child, 'gl.rotation')?.active).toBe(false)
    expect(line(analyze(embed(tri(), 'd1'), { ...ctx, sub: () => info }), 'st.nest')).toBeUndefined()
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
})
