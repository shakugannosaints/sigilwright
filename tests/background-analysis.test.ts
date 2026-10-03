import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game, designP } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'
import { libraryAnalysis } from '../src/ui/sigil/presentation'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import type { SigilDoc } from '../src/core/sigil/types'

const recipe = (): SigilDoc => ({ nextSeq: 5, shapes: [
  { id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 } },
  { id: 's2', seq: 2, prim: 'circle', p: { cx: 0, cy: 0, r: .7 } },
  { id: 's3', seq: 3, prim: 'arc', p: { x1: -.9, y1: 0, x2: .9, y2: 0, h: .9 } },
  { id: 's4', seq: 4, prim: 'arc', p: { x1: .9, y1: 0, x2: -.9, y2: 0, h: .9 } },
] })
const unlocked = () => {
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate(); return g
}

describe('background facts retain authoritative geometry and rewards', () => {
  it.each(['prims', 'shapes'] as const)('rejects an explicit %s violation before full trial analysis while preserving diagnostics', violation => {
    const g = unlocked(), doc = recipe(), trial = violation === 'prims' ? 't.lines' : 't.nest'
    if (violation === 'shapes') doc.shapes = [...doc.shapes, ...recipe().shapes.map(s => ({ ...s, id: `${s.id}b`, seq: s.seq + 4 }))]
    const check = vi.spyOn(g, 'trialCheck')
    expect(g.submitTrial(trial, doc)).toBe(false)
    expect(check).not.toHaveBeenCalled()
    expect(g.trialCheck(trial, doc)!.issues.map(i => i.key)).toContain(`trial.issue.${violation}`)
    const valid = recipe()
    valid.shapes.push(...Array.from({ length: 10 }, (_, i) => ({ id: `guide${i}`, seq: i + 5, prim: 'circle', p: { cx: 0, cy: 0, r: .5 }, guide: true })))
    expect(g.submitTrial('t.nest', valid)).toBe(true)
    expect(g.state.trials['t.nest']).toBe(g.trialCheck('t.nest', valid)!.score)
  })
  it('adopts curve results without synchronous rescanning and rejects edited or deleted designs', () => {
    const g = unlocked(), id = g.createDesign('curve', recipe()), request = g.pendingCurveScores()[0]
    const worker = new Game(deserialize(analysisSnapshot(g))), quality = worker.curveQuality(worker.state.designs[id].doc)
    expect(g.rememberCurveScore({ ...request, q: quality.contribution })).toBe(true)
    const compute = vi.spyOn(g, 'curveQuality')
    expect(g.pendingCurveScores()).toEqual([])
    expect(g.bestCurveP()).toBe(quality.contribution)
    expect(compute).not.toHaveBeenCalled()
    const original = new Game(deserialize(serialize(g.state)))
    g.state.run.manaTotal = new Decimal('1e12'); original.state.run.manaTotal = new Decimal('1e12')
    expect(g.ascendGain()).toEqual(original.ascendGain())
    expect(g.unityDesignOk()).toBe(original.unityDesignOk())
    g.saveDesign(id, { ...recipe(), shapes: recipe().shapes.slice(0, 3) })
    expect(g.rememberCurveScore({ ...request, q: quality.contribution })).toBe(false)
    expect(g.pendingCurveScores()).toHaveLength(1)
    expect(g.bestCurveP()).toBe(new Game(deserialize(serialize(g.state))).bestCurveP())
    g.deleteDesign(id); expect(g.rememberCurveScore({ ...request, q: quality.contribution })).toBe(false)
    expect(g.pendingCurveScores()).toEqual([])
  })

  it('invalidates parent curve scores on referenced edits, but preserves pure economic upgrades', () => {
    const g = unlocked(), child = g.createDesign('child', recipe())
    const doc = { ...recipe(), nextSeq: 6, shapes: [...recipe().shapes, { id: 's5', seq: 5, prim: 'sub', p: { did: Number(child.slice(1)), cx: .5, cy: 0, r: .3, rot: 0 } }] }
    const parent = g.createDesign('parent', doc)
    const requests = g.pendingCurveScores()
    for (const r of requests) { const q = g.curveQuality(g.state.designs[r.id].doc); g.rememberCurveScore({ ...r, q: q.eligible ? q.contribution : 0 }) }
    g.state.res.mana = new Decimal('1e100'); g.buyUpgradeN('u.ink', 1)
    expect(g.pendingCurveScores()).toEqual([])
    g.saveDesign(child, { ...recipe(), shapes: recipe().shapes.slice(0, 3) })
    expect(g.pendingCurveScores().map(r => r.id)).toEqual([child, parent])
    expect(g.rememberCurveScore({ ...requests.find(r => r.id === parent)!, q: 100 })).toBe(false)
  })

  it('shares exact editor analysis across saving, rejects context/trial/document mismatches and retains inscriptions', () => {
    const g = unlocked(), id = g.createDesign('one', recipe()), doc = { ...recipe(), ins: { text: 'ABCABC XYZ' } }
    const context = g.geometryContextKey(), version = g.designsKey()
    const result = new PreviewEngine().compute({ id: 1, snapshot: analysisSnapshot(g), doc, selfId: id, namedFound: [] })
    const analysis = unpackPreview(structuredClone(result))
    expect(g.rememberDraftAnalysis(doc, id, analysis, context, version)).toBe(true)
    expect(g.analyzeDoc(doc, id)).toBe(analysis)
    expect(g.draftAnalysis(doc)).toBeUndefined()
    expect(g.draftAnalysis({ ...doc, ins: { text: 'XYZXYZ' } }, id)).toBeUndefined()
    g.state.res.mana = new Decimal('1e100'); g.buyUpgradeN('u.ink', 1)
    expect(g.draftAnalysis(doc, id)).toBe(analysis)
    const expected = new Game(deserialize(serialize(g.state))).analyzeDoc(doc, id)
    for (const k of ['output', 'kind', 'total', 'm', 'ins', 'named', 'cores'] as const) expect(analysis[k]).toEqual(expected[k])
    g.saveDesign(id, doc)
    expect(g.analysisFor(id)).toBe(analysis)
    expect(g.pendingCurveScores()).toEqual([])
    expect(g.draftAnalysis(doc, id)).toBeUndefined()
    g.state.res.mana = new Decimal('1e100'); g.buyUpgradeN('u.capacity', 1)
    expect(g.rememberDraftAnalysis(doc, id, analysis, context, g.designsKey())).toBe(false)
    expect(new Game().draftAnalysis(doc, id)).toBeUndefined()
  })

  it('keeps geometric P in a compact summary even with active inscriptions', () => {
    const g = unlocked(), doc = { ...recipe(), ins: { text: 'ABCABC' } }, a = g.analyzeDoc(doc)
    expect(a.ins).toBeDefined()
    expect(libraryAnalysis(a).P).toBe(designP(a))
    expect(libraryAnalysis(a).P).toBe(a.ins!.raw.total)
  })

  it('reuses fixed curve benchmarks across equal documents without sharing mutable records', () => {
    const g = unlocked(), doc = recipe(), q = g.curveQuality(doc)
    expect(g.curveQuality(structuredClone(doc))).toEqual(q)
    const returned = g.curveQuality(doc); returned.contribution = -1
    expect(g.curveQuality(doc)).toEqual(q)
    doc.shapes[3].p.h = .4
    expect(g.curveQuality(doc)).toEqual(unlocked().curveQuality(doc))
  })

  it('keeps cheap prestige fields equal to full forecasts and strips irrelevant snapshot history', () => {
    const g = unlocked(), id = g.createDesign('curve', recipe())
    g.state.designs[id].history.push({ rev: 0, doc: recipe(), at: 0 })
    g.state.run.manaTotal = new Decimal('1e12'); g.bestCurveP()
    const heavy = vi.spyOn(g as unknown as { forecastRecovery: () => number }, 'forecastRecovery')
    for (const layer of ['reforge', 'ascend', 'unity'] as const) {
      const light = g.prestigePreview(layer, { recovery: false })
      expect(heavy).not.toHaveBeenCalled()
      const full = g.prestigePreview(layer)
      expect({ ...light, recoverySeconds: full.recoverySeconds }).toEqual(full)
      heavy.mockClear()
    }
    const snapshot = deserialize(analysisSnapshot(g))
    expect(snapshot.designs[id].history).toEqual([])
    expect(snapshot.designs[id].doc).toEqual(g.state.designs[id].doc)
    expect(snapshot.speedrun).toBeUndefined()
  })
})
