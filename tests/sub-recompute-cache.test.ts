import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { subInfoFromAnalysis } from '../src/core/sigil/sub-contract'
import { buildFeatures, buildFeaturesUncached } from '../src/core/sigil/features'
import { EconomicSigils, type SubCoupling } from '../src/core/sigil/economy'
import { emptyDoc, type AnalyzeContext } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'
import { savedEconomicPreview } from '../src/ui/sigil/economicPreview'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { ReferenceEconomicSigils } from './reference/economic-sigils'

afterEach(() => vi.restoreAllMocks())
const triangle = (r = .47) => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: r, rot: .17 }).doc
const square = () => addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .5, rot: 0 }).doc
const embedded = (id: string, r = .8) => addShape(emptyDoc(), 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r, rot: .13 }).doc
const setup = () => {
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.flags['legacy.subStarDepth'] = 2; g.state.life.precisionBest = .02; g.invalidate()
  return g
}
const canonical = (value: unknown) => JSON.stringify(value, (key, v) => key === 'ctx' ? undefined
  : v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)
function referenceSub(g: Game, depth: number, stack: string[], fixed?: number): NonNullable<AnalyzeContext['sub']> {
  const ctx = g.ctx(), base = fixed === undefined ? { ...ctx, ins: undefined,
    tune: (key: string, fallback: number) => key === 'core.sub.eff' ? 1 : ctx.tune(key, fallback) }
    : defaultContext({ capacity: fixed, precision: .03, symCap: 24, junctionCap: 40, wardTier: 6,
      subIdentity: ctx.subIdentity, subSymmetry: ctx.subSymmetry })
  return did => {
    const id = `d${did}`, saved = g.state.designs[id]
    if (!saved || stack.includes(id) || depth > (fixed === undefined ? g.stats.get('sub.depth') : 3)) return null
    return subInfoFromAnalysis(analyze(saved.doc, { ...base, sub: referenceSub(g, depth + 1, [...stack, id], fixed) }, { namedFilter: () => false }))
  }
}

describe('sub-body cache boundaries', () => {
  it('shares unchanged geometric exports across roots and permits only bounded authorized feedback', () => {
    const g = setup(), leaf = g.createDesign('leaf', triangle()), dependent = g.createDesign('dependent', embedded(leaf))
    const rule = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    const first = g.subResolver(1, ['d900'])(Number(leaf.slice(1)))
    rule.mockClear()
    expect(g.subResolver(1, ['d901'])(Number(leaf.slice(1)))).toEqual(first)
    expect(rule).not.toHaveBeenCalled()
    expect(g.subResolver(1, [])(Number(dependent.slice(1)))).not.toBeNull()
    expect(g.subResolver(1, [leaf])(Number(dependent.slice(1)))).not.toBeNull()
    g.saveDesign(leaf, embedded(dependent))
    for (const stack of [[], [leaf], [dependent]]) for (const depth of [1, 2, 3])
      expect(canonical(g.subResolver(depth, stack)(Number(dependent.slice(1)))))
        .toBe(canonical(g.subResolver(depth, [])(Number(dependent.slice(1)))))
    expect(g.subResolver(g.economicSubDepth() + 1, [])(Number(dependent.slice(1)))).toBeNull()
    g.state.research = []; g.invalidate()
    expect(g.subResolver(1, [leaf])(Number(dependent.slice(1)))).toBeNull()
  })

  it('shares fixed trial grandchildren across branches and calls, retaining depth and capacity', () => {
    const g = setup(), leaf = g.createDesign('leaf', triangle())
    const left = g.createDesign('left', embedded(leaf)), right = g.createDesign('right', embedded(leaf, .7))
    let doc = embedded(left, .4)
    doc = addShape(doc, 'sub', { did: Number(right.slice(1)), cx: .3, cy: 0, r: .4, rot: 0 }).doc
    const rule = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    const first = g.trialCheck('t.nest', doc)!
    const leafCalls = () => rule.mock.calls.filter(([f]) => f.shapes.length === 1 && f.shapes[0].prim === 'tri').length
    expect(leafCalls()).toBe(1); rule.mockClear()
    expect(canonical(g.trialCheck('t.nest', doc))).toBe(canonical(first)); expect(leafCalls()).toBe(0)
    for (const capacity of [30, 80]) {
      const ctx = g.trialCtx({ capacity } as Parameters<Game['trialCtx']>[0])
      expect(canonical(analyze(doc, ctx)))
        .toBe(canonical(analyze(doc, { ...ctx, sub: referenceSub(g, 1, [], capacity) })))
    }
    g.saveDesign(leaf, triangle(.6)); rule.mockClear(); g.trialCheck('t.nest', doc)
    expect(leafCalls()).toBe(1)
  })

  it('keeps saved economy warm for unrelated edits and recompiles referenced changes', () => {
    const g = setup(), leaf = g.createDesign('leaf', triangle()), root = g.createDesign('root', embedded(leaf))
    const unrelated = g.createDesign('other', triangle(.3)), initial = savedEconomicPreview(g, root)
    const rule = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    g.saveDesign(unrelated, triangle(.31)); expect(savedEconomicPreview(g, root)).toEqual(initial)
    expect(rule).not.toHaveBeenCalled()
    g.saveDesign(leaf, square()); expect(savedEconomicPreview(g, root)).not.toEqual(initial)
    expect(rule).toHaveBeenCalled()
  })

  it('keeps unchanged economic sub-bodies warm across placement drafts and Worker snapshots', () => {
    const g = setup(), leaf = g.createDesign('leaf', triangle()), root = g.createDesign('root', embedded(leaf))
    const engine = new EconomicPreviewEngine(), first = engine.evaluate({ seq: 1, snapshot: serialize(g.state), id: root, doc: embedded(leaf, .7) })
    const rule = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    engine.evaluate({ seq: 2, id: root, doc: embedded(leaf, .6) })
    expect(rule.mock.calls.filter(([f]) => f.shapes.some(s => s.prim === 'tri'))).toHaveLength(0)
    g.createDesign('unrelated', triangle(.3)); rule.mockClear()
    expect(engine.evaluate({ seq: 3, snapshot: serialize(g.state), id: root, doc: embedded(leaf, .7) }).economy).toEqual(first.economy)
    expect(rule).not.toHaveBeenCalled()
    g.saveDesign(leaf, square()); rule.mockClear()
    expect(engine.evaluate({ seq: 4, snapshot: serialize(g.state), id: root, doc: embedded(leaf, .7) }).economy).not.toEqual(first.economy)
    expect(rule).toHaveBeenCalled()
  })

  it('rejects same-revision replacement documents when carrying geometric caches', () => {
    const g = setup(), leaf = g.createDesign('leaf', triangle())
    const old = g.subResolver(1, [])(Number(leaf.slice(1)))
    const next = new Game(deserialize(serialize(g.state)))
    next.state.designs[leaf].doc = triangle(.7); next.invalidate(); next.reuseAnalysisCaches(g)
    expect(next.subResolver(1, [])(Number(leaf.slice(1)))).not.toEqual(old)
    const warm = new Game(deserialize(serialize(g.state))); warm.reuseAnalysisCaches(g)
    const rule = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    expect(warm.subResolver(1, [])(Number(leaf.slice(1)))).toEqual(old); expect(rule).not.toHaveBeenCalled()
  })
})

describe('pure nested contact cache', () => {
  it('matches cold features across child changes, current loads, active deduplication and hint tolerances', () => {
    let doc = embedded('d1')
    doc = addShape(doc, 'sub', { did: 2, cx: 0, cy: 0, r: .8, rot: .13 }).doc
    doc = addShape(doc, 'tri', { cx: .1, cy: 0, R: .6, rot: 0 }).doc
    const info = subInfoFromAnalysis(analyze(triangle(), defaultContext()))!
    const other = subInfoFromAnalysis(analyze(addShape(triangle(), 'circle', { cx: .2, cy: 0, r: .2 }).doc, defaultContext()))!
    for (const aliased of [true, false]) for (const load of [0, 100]) for (const local of [true, false]) for (const precision of [.02, .7])
      for (const tol of [.002, .03]) {
        const ctx = defaultContext({ precision, localSubLoad: local,
          sub: did => ({ ...(did === 1 || aliased ? info : other), load, expandedLoad: load }) })
        const expected = canonical(buildFeaturesUncached(doc, ctx, tol))
        const cached = buildFeatures(doc, ctx, tol)
        expect(canonical(cached)).toBe(expected)
        if (cached.points.length) { cached.points[0].p.x = 999; cached.points[0].ids.push('mutated') }
        expect(canonical(buildFeatures(doc, ctx, tol))).toBe(expected)
      }
  })
})

describe('economic memo settlement oracle', () => {
  it.each<SubCoupling>(['source', 'structure', 'field', 'inscription', 'legacy'])('preserves %s across overlays, aliases, cycles and depth', coupling => {
    const ctx = defaultContext({ capacity: 15, precision: .02, wardTier: 6,
      ins: { slots: 6, cap: 1.3, a: .08, p: .7, capRatio: .25 } })
    const docs = { d1: { doc: { ...addShape(triangle(), 'sub', { did: 2, cx: .1, cy: 0, r: .6, rot: .2 }).doc, ins: { text: 'ABBBBC' } } },
      d2: { doc: embedded('d1', .7) }, d3: { doc: triangle(.3) }, d4: { doc: triangle(.3) } }
    for (const cycles of [false, true]) for (const depth of [0, 1, 3]) {
      const transfer = { reference: 100, power: .5, coupling }, engine = new EconomicSigils(docs, ctx, depth, cycles, transfer)
      const aliasDraft = addShape(addShape(triangle(.4), 'sub', { did: 3, cx: .3, cy: 0, r: .5, rot: .2 }).doc,
        'sub', { did: 4, cx: .3, cy: 0, r: .5, rot: .2 }).doc
      for (const draft of [undefined, embedded('d1', .7), aliasDraft, embedded('d2', .6), undefined]) {
        const actual = engine.evaluate('d1', draft)!
        const expected = new ReferenceEconomicSigils(draft ? { ...docs, d1: { doc: draft } } : docs, ctx, depth, cycles, transfer).evaluate('d1')!
        expect(canonical({ analysis: actual.analysis, economy: actual.economy }))
          .toBe(canonical({ analysis: expected.analysis, economy: expected.economy }))
      }
    }
  })

  it('evicts interned identities together with bodies without changing subsequent aliases', () => {
    const ctx = defaultContext(), engine = new EconomicSigils({}, ctx, 1, false)
    for (let i = 0; i < 1030; i++) engine.evaluate('d1', triangle(.3 + i / 10000))
    const docs = { d1: { doc: addShape(embedded('d2', .5), 'sub', { did: 3, cx: 0, cy: 0, r: .5, rot: .13 }).doc },
      d2: { doc: triangle() }, d3: { doc: triangle() } }
    engine.updateDocuments(docs)
    const actual = engine.evaluate('d1')!, expected = new ReferenceEconomicSigils(docs, ctx, 1, false).evaluate('d1')!
    expect(canonical({ analysis: actual.analysis, economy: actual.economy }))
      .toBe(canonical({ analysis: expected.analysis, economy: expected.economy }))
  })
})
