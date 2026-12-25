import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { serialize } from '../src/core/save/save'
import { EconomicSigils } from '../src/core/sigil/economy'
import type { SigilDoc } from '../src/core/sigil/types'
import { economicPreview, economicVersion, packEconomy, savedEconomicPreview } from '../src/ui/sigil/economicPreview'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { finishSteps } from '../src/core/steps'
import { computeSummary, LibrarySummaries } from '../src/ui/blueprint/librarySummaries'
import { packPreview } from '../src/ui/studio/preview'

afterEach(() => vi.restoreAllMocks())

it('reuses verified startup amplifier geometry for economic details and rejects a changed source body', () => {
  const g = new Game(), doc: SigilDoc = { nextSeq: 3, shapes: [
    { id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .5 } },
    { id: 's2', seq: 2, prim: 'circle', p: { cx: 0, cy: 0, r: .7 } },
  ] }
  const id = g.createDesign('增幅阵', doc)
  g.analysisFor(id)
  const { analysis, ...row } = g.geometryCacheEntries().find(r => r.id === id)!
  const geometry = { ...row, preview: packPreview(1, analysis) }
  const request = { seq: 1, snapshot: analysisSnapshot(g), doc, id, inspect: true }
  const expected = new EconomicPreviewEngine().evaluate(request)
  const rule = vi.spyOn(R.rules.must('gl.rotation'), 'evaluate')
  expect(finishSteps(new EconomicPreviewEngine().evaluateSteps({ ...request, geometry: structuredClone(geometry) }))).toEqual(expected)
  expect(rule).not.toHaveBeenCalled()
  const changed = { ...doc, shapes: doc.shapes.map(s => ({ ...s, p: { ...s.p, r: s.p.r * .8 } })) }
  g.state.designs[id] = { ...g.state.designs[id], doc: changed }; g.invalidate()
  const next = { ...request, snapshot: analysisSnapshot(g), doc: changed }
  const revised = new EconomicPreviewEngine().evaluate(next)
  rule.mockClear()
  expect(finishSteps(new EconomicPreviewEngine().evaluateSteps({ ...next, geometry: structuredClone(geometry) }))).toEqual(revised)
  expect(rule).toHaveBeenCalled()
})

const frame = (child?: number, radius = .45): SigilDoc => ({ nextSeq: 4, shapes: [
  { id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: radius, rot: 0 } },
  { id: 's2', seq: 2, prim: 'circle', p: { cx: 0, cy: 0, r: radius } },
  ...(child ? [{ id: 's3', seq: 3, prim: 'sub', p: { did: child, cx: 0, cy: 0, r: .9, rot: .1 } }] : []),
] })
const setup = (cycles = true) => {
  const g = new Game()
  g.state.ward = 4; g.state.research = ['r.sub', 'r.sub.depth5', ...(cycles ? ['r.sub.cycle'] : [])]
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  const leaf = g.createDesign('leaf', frame())
  const left = g.createDesign('left', frame(Number(leaf.slice(1))))
  const right = g.createDesign('right', frame(Number(leaf.slice(1)), .55))
  return { g, leaf, left, right }
}

it('shares the saved-design engine across library rows without changing saved state', () => {
  const { g, left, right } = setup(), cache = new LibrarySummaries()
  const expected = [left, right].map(id => packEconomy(g.economicForDoc(g.state.designs[id].doc, id)))
  const evaluate = vi.spyOn(EconomicSigils.prototype, 'evaluate')
  const before = serialize(g.state)
  for (const [index, id] of [left, right].entries()) {
    const summary = computeSummary(g, { id, key: cache.key(g, id) })
    expect(summary.analysis.economy).toEqual(expected[index])
  }
  expect(evaluate).toHaveBeenCalledTimes(2)
  expect(evaluate.mock.contexts[0]).toBe(evaluate.mock.contexts[1])
  expect(serialize(g.state)).toBe(before)
})

it('invalidates changed child bodies within the saved engine and rebuilds changed economic contexts', () => {
  const { g, leaf, left } = setup(), evaluate = vi.spyOn(EconomicSigils.prototype, 'evaluate')
  const initial = savedEconomicPreview(g, left)
  g.renameDesign(leaf, 'renamed'); expect(savedEconomicPreview(g, left)).toEqual(initial)
  expect(evaluate.mock.contexts[1]).toBe(evaluate.mock.contexts[0])
  g.saveDesign(leaf, frame(undefined, .6)); const revised = savedEconomicPreview(g, left)
  expect(evaluate.mock.contexts[2]).toBe(evaluate.mock.contexts[1])
  expect(revised).toEqual(packEconomy(g.economicForDoc(g.state.designs[left].doc, left)))
  const previousEngine = evaluate.mock.contexts.at(-2)
  g.state.flags['legacy.subDepth'] = 8; g.invalidate()
  expect(savedEconomicPreview(g, left)).toEqual(packEconomy(g.economicForDoc(g.state.designs[left].doc, left)))
  expect(evaluate.mock.contexts.at(-2)).not.toBe(previousEngine)
})

it('invalidates same-version state and design-table replacements on the same Game', () => {
  const { g, leaf, left } = setup(), version = economicVersion(g)
  const initial = savedEconomicPreview(g, left), replacement = setup().g
  replacement.state.designs[leaf].doc = { nextSeq: 1, shapes: [] }
  g.state = replacement.state; g.invalidate()
  expect(economicVersion(g)).toBe(version)
  const replaced = savedEconomicPreview(g, left)
  expect(replaced).not.toEqual(initial)
  expect(replaced).toEqual(packEconomy(g.economicForDoc(g.state.designs[left].doc, left)))
  const state = g.state
  g.state.designs = { ...g.state.designs, [leaf]: { ...g.state.designs[leaf], doc: frame(undefined, .7) } }
  g.invalidate()
  expect(g.state).toBe(state)
  expect(economicVersion(g)).toBe(version)
  const revised = savedEconomicPreview(g, left)
  expect(revised).not.toEqual(replaced)
  expect(revised).toEqual(packEconomy(g.economicForDoc(g.state.designs[left].doc, left)))
})

it.each([false, true])('preserves root-specific cycle semantics with cycles enabled=%s', cycles => {
  const { g, left, right } = setup(cycles)
  g.saveDesign(left, frame(Number(right.slice(1))))
  g.saveDesign(right, frame(Number(left.slice(1)), .6))
  for (const id of [left, right, left])
    expect(savedEconomicPreview(g, id)).toEqual(packEconomy(g.economicForDoc(g.state.designs[id].doc, id)))
  const draft = frame(Number(left.slice(1)), .7), before = serialize(g.state)
  expect(economicPreview(g, draft, left)).toEqual(packEconomy(g.economicForDoc(draft, left)))
  expect(serialize(g.state)).toBe(before)
  const preview = economicPreview(g, draft, left)
  g.saveDesign(left, draft)
  expect(packEconomy(g.productionShape(left)?.economy)).toEqual(preview)
})

it('keeps unchanged saved clones cacheable, true drafts isolated and detached roots unchanged', () => {
  const { g, left } = setup(), saved = g.state.designs[left].doc
  const expected = packEconomy(g.economicForDoc(saved, left)), evaluate = vi.spyOn(EconomicSigils.prototype, 'evaluate')
  expect(economicPreview(g, structuredClone(saved), left)).toEqual(expected)
  expect(evaluate).toHaveBeenCalledExactlyOnceWith(left, undefined)
  const cached = evaluate.mock.results[0].value, engine = evaluate.mock.contexts[0]
  const draft = structuredClone(saved); draft.shapes[0].p.R = .7
  const before = serialize(g.state)
  const preview = economicPreview(g, draft, left)
  expect(evaluate).toHaveBeenLastCalledWith(left, draft)
  expect(evaluate.mock.contexts[1]).toBe(engine)
  expect(evaluate.mock.results[1].value).not.toBe(cached)
  expect(savedEconomicPreview(g, left)).toEqual(expected)
  expect(evaluate.mock.results[2].value).toBe(cached)
  expect(preview).toEqual(packEconomy(g.economicForDoc(draft, left)))
  expect(economicPreview(g, draft)).toEqual(packEconomy(g.economicForDoc(draft)))
  expect(serialize(g.state)).toBe(before)
  expect(savedEconomicPreview(new Game(), left)).toBeUndefined()
})

it('retains one Worker Game until a replacement snapshot and agrees with fresh evaluation', () => {
  const { g, left } = setup(), engine = new EconomicPreviewEngine()
  const first = frame(Number(left.slice(1)), .6), second = frame(Number(left.slice(1)), .7)
  expect(() => engine.evaluate({ seq: 0, doc: first, id: left })).toThrow('initial snapshot')
  const overlay = vi.spyOn(Game.prototype, 'economicForDoc')
  const result1 = engine.evaluate({ seq: 1, snapshot: analysisSnapshot(g), doc: first, id: left })
  const result2 = engine.evaluate({ seq: 2, doc: second, id: left })
  expect(overlay.mock.contexts[0]).toBe(overlay.mock.contexts[1])
  expect(result1).toEqual({ seq: 1, economy: packEconomy(g.economicForDoc(first, left)) })
  expect(result2).toEqual({ seq: 2, economy: packEconomy(g.economicForDoc(second, left)) })
  g.state.flags['legacy.subDepth'] = 8; g.invalidate()
  const index = overlay.mock.contexts.length
  const result3 = engine.evaluate({ seq: 3, snapshot: analysisSnapshot(g), doc: second, id: left })
  expect(overlay.mock.contexts[index]).not.toBe(overlay.mock.contexts[0])
  expect(result3).toEqual({ seq: 3, economy: packEconomy(g.economicForDoc(second, left)) })
})

it('carries ordinary draft geometry across income snapshots without re-solving or certifying the work', () => {
  const { g, leaf } = setup(), engine = new EconomicPreviewEngine(), doc = frame()
  g.state.designs[leaf].unresolved = true; g.invalidate()
  const request = { seq: 1, snapshot: analysisSnapshot(g), doc, id: leaf, inspect: true }
  engine.evaluate(request)
  const rule = vi.spyOn(R.rules.all().find(r => r.phase === 'core')!, 'evaluate')
  g.state.upgrades['u.aff.fire'] = 1; g.invalidate()
  const result = engine.evaluate({ ...request, seq: 2, snapshot: analysisSnapshot(g) })
  expect(rule).not.toHaveBeenCalled()
  expect(result).toEqual(new EconomicPreviewEngine().evaluate({ ...request, seq: 2, snapshot: analysisSnapshot(g) }))
  expect(g.state.designs[leaf].unresolved).toBe(true)
})

it('still recognizes names lazily after an economic-only geometry cache hit', () => {
  const { g, leaf } = setup(), doc = frame()
  g.inspectEconomicDoc(doc, leaf)
  const detect = vi.spyOn(R.named.all()[0], 'detect')
  const a = g.analyzeDoc(doc, leaf)
  expect(detect).toHaveBeenCalled()
  expect(a.named).toEqual(new Game().analyzeDoc(doc).named)
  detect.mockClear(); g.analyzeDoc(doc, leaf)
  expect(detect).not.toHaveBeenCalled()
})

it('reuses the opened design on the first edit before replacing the worker draft', () => {
  const { g, leaf } = setup(), engine = new EconomicPreviewEngine()
  const opened = { seq: 1, snapshot: analysisSnapshot(g), doc: g.state.designs[leaf].doc, id: leaf, inspect: true }
  const original = finishSteps(engine.evaluateSteps(opened))
  // The first comparison changes the economic context key and sends a new snapshot.
  const edit = { ...opened, seq: 2, snapshot: analysisSnapshot(g), doc: frame(undefined, .63), compare: true }
  const expected = new EconomicPreviewEngine().evaluate(edit)
  const rule = vi.spyOn(R.rules.must('gl.rotation'), 'evaluate')
  const changed = finishSteps(engine.evaluateSteps(edit))
  expect(changed).toEqual(expected)
  expect(changed.baseline?.economy).toEqual(original.economy)
  expect(rule).toHaveBeenCalledTimes(1)
})

it('keeps both current and saved comparison geometry warm across income snapshots', () => {
  const { g, leaf } = setup(), doc = frame(undefined, .63), engine = new EconomicPreviewEngine()
  const request = { seq: 1, snapshot: analysisSnapshot(g), doc, id: leaf, inspect: true, compare: true }
  finishSteps(engine.evaluateSteps(request))
  const rule = vi.spyOn(R.rules.all().find(r => r.phase === 'core')!, 'evaluate')
  g.state.upgrades['u.aff.fire'] = 1; g.invalidate()
  const next = { ...request, seq: 2, snapshot: analysisSnapshot(g) }
  const result = finishSteps(engine.evaluateSteps(next))
  expect(rule).not.toHaveBeenCalled()
  expect(result).toEqual(new EconomicPreviewEngine().evaluate(next))
  expect(result.baseline).toBeDefined()
})

it('does not lose the current draft recognition state after a baseline comparison', () => {
  const { g, leaf } = setup(), doc = frame(undefined, .63)
  const current = g.analyzeDoc(doc, leaf)
  g.rememberDraftAnalysis(doc, leaf, current, g.geometryContextKey(), g.designsKey())
  const detect = vi.spyOn(R.named.all()[0], 'detect')
  finishSteps(g.inspectEconomicBaselineSteps(g.state.designs[leaf].doc, leaf))
  expect(g.analyzeDoc(doc, leaf)).toBe(current)
  expect(detect).not.toHaveBeenCalled()
})
