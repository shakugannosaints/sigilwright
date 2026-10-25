import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { serialize } from '../src/core/save/save'
import { finishSteps } from '../src/core/steps'
import { ELEMENTS, type ElementId } from '../src/core/sigil/types'
import { setLocale } from '../src/i18n'
import { Recommendation } from '../src/ui/codex/Recommendation'
import { copyRecommendation, measureRecommendation, recommendationContext, recommendationElements, recommendationGame, recommendationSnapshot,
  recommendSigils, RECOMMENDATION_LIMIT, RECOMMENDATION_SHAPES, type RecommendationTarget } from '../src/ui/codex/recommendationEngine'
import { designRates } from '../src/ui/studio/metrics'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { searchWiki, wikiEntryText } from '../src/ui/codex/wikiText'
import { amplifierCapacity } from '../src/content/economy/nodes'

afterEach(() => { setLocale('zh-CN'); vi.restoreAllMocks() })

function progressed(ward = 3) {
  const g = new Game()
  g.state.ward = ward
  g.state.research = R.research.all().filter(r => !r.disabled && !r.retired && (r.tier ?? 1) <= ward).map(r => r.id)
  for (const id of ['core.tri', 'core.square', 'core.hex', 'core.spokes', 'core.pent', 'dv.confluence', 'dv.triconfluence', 'st.circum', 'st.in', 'st.chain', 'gl.sym', 'gl.lead', 'ins.word'])
    if (R.rules.has(id)) g.state.rules[id] = 'mastered'
  g.invalidate()
  return g
}

describe('bounded native sigil recommendations', () => {
  it('offers only mastered element channels with current drawing licences', () => {
    const g = new Game()
    expect(recommendationElements(g)).toEqual(['fire'])
    g.state.rules['core.square'] = 'mastered'; g.invalidate()
    expect(recommendationElements(g)).not.toContain('earth')
    g.state.research.push('r.square'); g.invalidate()
    expect(recommendationElements(g)).toContain('earth')
    expect(recommendationElements(g)).not.toContain('magma')
    g.state.ward = 2; g.state.rules['dv.confluence'] = 'mastered'; g.invalidate()
    expect(recommendationElements(g)).toContain('magma')
    expect(recommendationElements(g)).not.toContain('fireWind')
    expect(recommendationElements(progressed(6)).sort()).toEqual([...ELEMENTS].sort())
  })

  it('improves a new player starting point using editable native geometry, without changing player state', () => {
    const g = new Game(), before = serialize(g.state)
    const result = finishSteps(recommendSigils(g, { kind: 'generator', elements: ['fire'] }))
    expect(result.candidates.length).toBeGreaterThan(0)
    expect(result.tested).toBeLessThanOrEqual(RECOMMENDATION_LIMIT)
    expect(serialize(g.state)).toBe(before)
    const best = result.candidates[0]
    expect(Number(best.rates.fire)).toBeGreaterThan(.1)
    for (const candidate of result.candidates) {
      expect(candidate.doc.shapes.length).toBeLessThanOrEqual(RECOMMENDATION_SHAPES)
      expect(candidate.doc.shapes.every(s => g.isUnlocked('prim', s.prim))).toBe(true)
      expect(candidate.doc.shapes.some(s => s.prim === 'sub' || s.paint || s.ink)).toBe(false)
      expect(candidate.doc.ins).toBeUndefined()
    }
  })

  it.each<ElementId[]>([['fire', 'water'], ['magma'], ['thunder', 'dust'], ['aether'], ['fireEarthWater']])('settles all requested channels natively: %j', (...elements) => {
    const g = progressed(6), before = serialize(g.state), target = { kind: 'generator' as const, elements }
    const result = finishSteps(recommendSigils(g, target))
    expect(result.candidates.length).toBeGreaterThan(0)
    const candidate = result.candidates[0], id = g.createDesign('native comparison', candidate.doc)
    const shape = g.productionShape(id)!, native = designRates({ ...shape, economy: shape.economy && {
      output: Object.fromEntries(ELEMENTS.map(e => [e, shape.economy!.output[e].toString()])) as Record<ElementId, string>,
      geometricFour: shape.economy.geometricFour.toString(), total: shape.economy.total.toString(),
    } }, g)
    for (const e of elements) {
      expect(native[e].gt(0), e).toBe(true)
      expect(native[e].eq(candidate.rates[e]!), e).toBe(true)
    }
    expect(before).not.toBe(serialize(g.state)) // Only the explicit copy changes documents.
    expect(result.candidates.every(c => !c.doc.ins || c.doc.ins.text.replace(/\s/g, '').length <= g.ctx().ins!.slots)).toBe(true)
  })

  it('scores amplification and real throughput under the same native budget', () => {
    const g = progressed(), target: RecommendationTarget = { kind: 'amplifier' }
    const result = finishSteps(recommendSigils(g, target)), best = result.candidates[0]
    expect(best.m).toBeGreaterThan(1)
    expect(Number(best.throughput)).toBeGreaterThan(0)
    const id = g.createDesign('amp', best.doc), shape = g.productionShape(id)!
    expect(shape.kind).toBe('amplifier')
    expect(shape.m).toBe(best.m)
    expect(amplifierCapacity({ stats: g.stats, analysis: shape }).eq(best.throughput)).toBe(true)
    expect(best.score).toBeCloseTo(Math.log10(best.m - 1) + .5 * Math.log10(Number(best.throughput)), 8)
  })

  it('rejects locked targets, precision failures and empty target sets', () => {
    const g = new Game()
    for (const elements of [[], ['water'], ['fire', 'water']] as ElementId[][])
      expect(() => finishSteps(recommendSigils(g, { kind: 'generator', elements }))).toThrow('recommendation.target')
    expect(finishSteps(measureRecommendation(g, { kind: 'generator', elements: ['fire'] }, {
      shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .0001, rot: 0 } }], nextSeq: 2,
    }, 'nested'))).toBeUndefined()
  })

  it('honours work limits and deterministic ordering', () => {
    const g = new Game(), target: RecommendationTarget = { kind: 'generator', elements: ['fire'] }
    const budget = { candidates: 2, ms: 10_000 }
    const first = finishSteps(recommendSigils(g, target, undefined, budget))
    const second = finishSteps(recommendSigils(g, target, undefined, budget))
    expect(first.tested).toBe(2)
    expect(second.candidates).toEqual(first.candidates)
    expect(first.candidates[0].score).toBeGreaterThanOrEqual(first.candidates.at(-1)!.score)
  })

  it('isolates snapshots and rejects changed capabilities while permitting unrelated library edits', () => {
    const g = progressed()
    g.state.album.push({ id: 'w1', did: 'd123', name: 'retained reward', P: 1e6, doc: { shapes: [], nextSeq: 1 }, sig: [], named: [], at: 1 })
    g.invalidate()
    const probe = recommendationGame(recommendationSnapshot(g)), blueprint = JSON.stringify(g.state.blueprint)
    expect(recommendationContext(probe)).toBe(recommendationContext(g))
    expect(probe.state.designOrder).toEqual([])
    const result = finishSteps(recommendSigils(probe, { kind: 'generator', elements: ['fire'] }))
    const id = copyRecommendation(g, result, 0, 'copy')!
    expect(g.state.designs[id].doc).toEqual(result.candidates[0].doc)
    expect(g.state.designs[id].doc).not.toBe(result.candidates[0].doc)
    expect(JSON.stringify(g.state.blueprint)).toBe(blueprint)
    g.state.rules['st.chamber'] = 'mastered'; g.invalidate()
    const order = [...g.state.designOrder]
    expect(copyRecommendation(g, result, 0, 'stale')).toBeUndefined()
    expect(g.state.designOrder).toEqual(order)
  })
})

it.each(['zh-CN', 'en-US'] as const)('exposes touch controls and a searchable detailed wiki with resolved text in %s', locale => {
  setLocale(locale)
  const html = renderToStaticMarkup(<Recommendation />)
  expect(html).toContain('data-recommend-start')
  expect(html).toContain('type="checkbox"')
  expect(html).toContain('data-wiki-article="recommendation"')
  expect(html).not.toMatch(/>recommend\.[\w.-]+</)
  const entry = WIKI_ENTRIES.find(e => e.id === 'recommendation')!, text = wikiEntryText(entry)
  expect(text).not.toMatch(/\{\w+\}|wiki\.[\w.-]+/)
  expect(text.length).toBeGreaterThan(500)
  expect(searchWiki(locale === 'zh-CN' ? '法阵推荐' : 'Sigil recommendations').map(e => e.id)).toContain('recommendation')
})
