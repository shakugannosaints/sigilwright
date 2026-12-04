import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { emptyDoc } from '../src/core/sigil/types'
import { PreviewEngine, unpackPreview, type PreviewReply, type PreviewMessage } from '../src/ui/studio/preview'
import { serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import * as analysis from '../src/core/sigil/analyze'
import { curveSampleDocument } from '../src/content/economy/subarray-samples'
import { addShape } from '../src/core/sigil/ops'

afterEach(() => vi.restoreAllMocks())

const recipe = curveSampleDocument

describe('sidebar curve benchmark matches unity', () => {
  it('keeps the full-analysis score while skipping irrelevant named-pattern recognition', () => {
    const g = new Game(newState()), doc = recipe(), ctx = g.trialCtx({ capacity: 80 } as Parameters<Game['trialCtx']>[0])
    const plain = { ...doc, shapes: doc.shapes.filter(s => !['arc', 'curve'].includes(R.primitives.must(s.prim).family)) }
    const full = analysis.analyze(doc, ctx), base = analysis.analyze(plain, ctx)
    const contribution = Math.max(0, full.total - base.total)
    const detectors = R.named.all().map(def => vi.spyOn(def, 'detect'))
    const q = g.curveQuality(doc)
    expect(q).toEqual({ contribution, share: contribution / full.total, total: full.total, eligible: true })
    for (const detector of detectors) expect(detector).not.toHaveBeenCalled()
  })
  it('reuses the comparison after a curve-only edit and recalculates it after a straight-stroke edit', () => {
    const g = new Game(), doc = recipe()
    const curved = addShape(doc, 'arc', { x1: -.3, y1: .4, x2: .3, y2: .4, h: .08 }).doc
    const changed = addShape(curved, 'tri', { cx: .66, cy: .58, R: .08, rot: .2 }).doc
    const solve = vi.spyOn(analysis, 'analyze')
    g.curveQuality(doc)
    const edited = g.curveQuality(curved), withTriangle = g.curveQuality(changed)
    const comparisons = solve.mock.calls.map(([drawing]) => drawing).filter(drawing =>
      drawing.shapes.every(s => !['arc', 'curve'].includes(R.primitives.must(s.prim).family)))
    expect(comparisons).toHaveLength(2)
    expect(comparisons[1].shapes).toHaveLength(comparisons[0].shapes.length + 1)
    expect(edited).toEqual(new Game().curveQuality(curved))
    expect(withTriangle).toEqual(new Game().curveQuality(changed))
  })
  it('reports the verified recipe and matches the saved-design gate', () => {
    const state = newState(); state.ward = 4; state.research.push('r.arc')
    const g = new Game(state), d = recipe(), q = g.curveQuality(d)
    expect(q.contribution).toBeGreaterThanOrEqual(g.stats.get('unity.designP'))
    expect(q.share).toBeGreaterThanOrEqual(0.2)
    expect(q.eligible).toBe(true)
    g.createDesign('闭合流线', d)
    expect(g.bestCurveP()).toBe(q.contribution)
  })
  it('does not qualify decorative curves without a curve structure rule', () => {
    const g = new Game(newState()), d = recipe()
    const broken = { ...d, shapes: d.shapes.filter(s => s.seq % 4 !== 0) }
    expect(g.curveQuality(broken).eligible).toBe(false)
    expect(g.curveQuality(emptyDoc()).contribution).toBe(0)
  })
  it('keeps the benchmark independent of workshop strengthening', () => {
    const a = new Game(newState()), state = newState()
    state.research.push('r.d.stream'); state.researchLv['r.d.stream'] = 8
    state.stars.push('s4.arc'); state.upgrades['u.ink'] = 30
    const b = new Game(state)
    expect(b.curveQuality(recipe())).toEqual(a.curveQuality(recipe()))
  })
  it.each([false, true])('streams exact geometry before scoring and honors cancellation (%s)', async cancel => {
    const request = { id: 7, doc: recipe(), snapshot: serialize(newState()), namedFound: [], staged: true }
    const expected = unpackPreview(new PreviewEngine().compute(request))
    const replies: PreviewReply[] = []
    const worker = {
      onmessage: undefined as unknown as (event: { data: PreviewMessage }) => Promise<void>,
      postMessage(reply: PreviewReply, transfer: Transferable[] = []) {
        replies.push(structuredClone(reply, { transfer }))
        if (cancel && reply.type === 'geometry') void worker.onmessage({ data: { type: 'cancel', id: reply.id } })
      },
    }
    vi.stubGlobal('self', worker)
    try {
      const { installAnalysisWorker } = await import('../src/ui/studio/analysis.worker')
      installAnalysisWorker()
      await worker.onmessage({ data: request })
      await worker.onmessage({ data: { type: 'cancel', id: request.id } })
      const geometry = replies.find(reply => reply.type === 'geometry')
      if (geometry?.type !== 'geometry') throw new Error('Missing early geometry')
      const early = unpackPreview(geometry)
      expect(early.curveQuality).toBeUndefined()
      const quality = replies.find(reply => reply.type === 'quality')
      if (cancel) {
        expect(quality).toBeUndefined()
        expect(replies.at(-1)?.type).toBe('cancelled')
      } else {
        expect({ ...early, curveQuality: quality?.quality }).toEqual(expected)
      }
    } finally { vi.unstubAllGlobals() }
  })
  it('preserves curve metrics in the worker preview transfer', () => {
    const state = newState(); state.ward = 4; state.research.push('r.arc')
    const doc = recipe(), engine = new PreviewEngine()
    const reply = engine.compute({ id: 1, snapshot: serialize(state), doc, namedFound: [] })
    const transferred = structuredClone(reply)
    expect(unpackPreview(transferred).curveQuality).toEqual(new Game(state).curveQuality(doc))
  })
})
