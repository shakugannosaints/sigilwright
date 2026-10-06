import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { EconomicSigils } from '../src/core/sigil/economy'
import { ReferenceGeometry } from '../src/core/sigil/reference-geometry'
import { addShape } from '../src/core/sigil/ops'
import { subInfoFromAnalysis } from '../src/core/sigil/sub-contract'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { serialize } from '../src/core/save/save'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'

afterEach(() => vi.restoreAllMocks())
const tri = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc
const sub = (doc: SigilDoc, did: number, cx = 0, rot = 0) => addShape(doc, 'sub', { did, cx, cy: 0, r: .3, rot }).doc
const ctx = defaultContext({ capacity: 100, precision: .02, wardTier: 6 })
const facts = (a: ReturnType<typeof analyze>) => ({ order: a.features.geometry?.order,
  mirror: a.symmetry.mirror, nest: a.lines.find(l => l.rule === 'st.nest')?.count })

describe('shared finite reference geometry', () => {
  it.each([1, 2, 4])('matches an independently unfolded self/mutual graph at depth %i', depth => {
    const graphs: Record<string, { doc: SigilDoc }>[] = [{ d1: { doc: sub(tri(), 1) } },
      { d1: { doc: sub(tri(), 2) }, d2: { doc: sub(tri(), 1, 0, .17) } }]
    for (const docs of graphs) {
      // Explicit tree expansion is an oracle for the DAG, independent of its
      // memo keys, cycle detection and traversal implementation.
      const unfold = (id: string, remaining: number): ReturnType<typeof analyze> => {
        const saved = docs[id]
        const doc = remaining === 0 ? { ...saved.doc, shapes: saved.doc.shapes.map(s => s.prim === 'sub'
          ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r }, bind: undefined } : s) } : saved.doc
        return analyze(doc, { ...ctx, sub: did => remaining > 0 ? subInfoFromAnalysis(unfold(`d${did}`, remaining - 1)) : null }, { namedFilter: () => false })
      }
      const actual = new ReferenceGeometry(docs, ctx, depth, true).evaluate('d1')!.analysis
      expect(facts(actual)).toEqual(facts(unfold('d1', depth)))
      expect(actual.features.geometry?.order).toBe(3)
      expect(actual.lines.find(l => l.rule === 'st.nest')?.count).toBe(1)
      expect(facts(actual)).toEqual(facts(new EconomicSigils(docs, ctx, depth, true).evaluate('d1')!.analysis))
    }
  })

  it('keeps missing references and locked cycles opaque, and requires an independent parent frame', () => {
    const docs = { d1: { doc: sub(tri(), 1) }, d2: { doc: sub(emptyDoc(), 1) } }
    const locked = new ReferenceGeometry(docs, ctx, 3, false).evaluate('d1')!.analysis
    expect(locked.features.geometry?.order).toBe(1)
    expect(locked.lines.find(l => l.rule === 'st.nest')).toBeUndefined()
    const engine = new ReferenceGeometry(docs, ctx, 3, true)
    const shell = engine.evaluate('d2')!.analysis
    expect(shell.features.geometry?.order).toBe(3)
    expect(shell.lines.find(l => l.rule === 'st.nest')).toBeUndefined()
    const broken = engine.evaluate('d1', sub(tri(), 1, .4))!.analysis
    expect(broken.features.geometry?.order).toBe(1)
    expect(broken.lines.find(l => l.rule === 'st.nest')).toBeUndefined()
    expect(engine.evaluate('d1', sub(tri(), 999))!.analysis.features.geometry?.order).toBe(1)
  })

  it('evaluates an edited root throughout feedback and invalidates equal-revision replacements', () => {
    const docs = { d1: { doc: sub(tri(), 1) } }, engine = new ReferenceGeometry(docs, ctx, 3, true)
    expect(engine.evaluate('d1')!.analysis.features.geometry?.order).toBe(3)
    const square = sub(addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .8, rot: 0 }).doc, 1)
    const edited = engine.evaluate('d1', square)!.analysis
    expect(edited.features.geometry?.order).toBe(4)
    expect(edited.features.ctx?.sub?.(1)?.geometry?.order).toBe(4)
    expect(engine.evaluate('d1')!.analysis.features.geometry?.order).toBe(3)
    docs.d1.doc = square; engine.updateDocuments(docs)
    expect(engine.evaluate('d1')!.analysis.features.geometry?.order).toBe(4)
  })

  it('restores sibling aliases atomically even when the body cache must be evicted', () => {
    const docs: Record<string, { doc: SigilDoc }> = {}, same = tri()
    let root = emptyDoc()
    for (let i = 1; i <= 1030; i++) { docs[`d${i}`] = { doc: same }; root = sub(root, i) }
    const engine = new ReferenceGeometry(docs, ctx, 1, false), restored = engine.context(ctx, root, 'd0')
    const first = restored.subIdentity!(1)
    for (let i = 2; i <= 1030; i++) expect(restored.subIdentity!(i)).toBe(first)
    expect(restored.sub!(1030)?.geometry?.order).toBe(3)
  })

  it('shares fanout bodies by level, stays warm, and retains them across unchanged worker snapshots', () => {
    const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate()
    const root = g.createDesign('root', tri()), did = Number(root.slice(1))
    let doc = tri()
    for (let i = 0; i < 12; i++) doc = sub(doc, did, 0, i * Math.PI / 6)
    g.saveDesign(root, doc)
    const evaluate = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    const initial = g.analysisFor(root)!
    expect(initial.features.geometry?.order).toBe(3)
    expect(evaluate.mock.calls.length).toBeLessThanOrEqual(g.economicSubDepth() + 1)
    evaluate.mockClear(); expect(g.analysisFor(root)).toBe(initial)
    expect(evaluate).not.toHaveBeenCalled()
    const preview = new PreviewEngine(), request = { id: 1, snapshot: serialize(g.state), selfId: root, doc, namedFound: [] }
    expect(facts(unpackPreview(preview.compute(request)))).toEqual(facts(initial))
    evaluate.mockClear(); g.createDesign('unrelated', tri())
    expect(facts(unpackPreview(preview.compute({ ...request, id: 2, snapshot: serialize(g.state) })))).toEqual(facts(initial))
    expect(evaluate).not.toHaveBeenCalled()
    const draft = sub(addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .8, rot: 0 }).doc, did)
    expect(unpackPreview(preview.compute({ ...request, id: 3, snapshot: undefined, doc: draft })).features.geometry?.order).toBe(4)
  })
})
