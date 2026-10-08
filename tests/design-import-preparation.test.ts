import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game, type PreparedDesignImport } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { emptyDoc } from '../src/core/sigil/types'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { importDesignInBackground, type DesignImportSource, type ImportReply, type ImportRequest } from '../src/ui/studio/designImport'
import { unpackPreview } from '../src/ui/studio/preview'
import { ANALYSIS_IDLE_TIMEOUT } from '../src/core/performance'
import type { DesignPackage } from '../src/core/save/designPackage'

const scope = { onmessage: undefined as ((event: { data: ImportRequest }) => void) | undefined,
  postMessage: (data: ImportReply, options?: StructuredSerializeOptions) => { replies.push(structuredClone(data, options)) } }
let replies: ImportReply[] = []
beforeAll(async () => { vi.stubGlobal('self', scope); (await import('../src/ui/studio/import.worker')).installImportWorker() })
beforeEach(() => { replies = []; vi.stubGlobal('self', scope); vi.stubGlobal('Worker', ControlledWorker); ControlledWorker.instances = [] })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
afterAll(() => vi.unstubAllGlobals())
class ControlledWorker {
  static instances: ControlledWorker[] = []
  posts: ImportRequest[] = []
  onmessage?: ((event: { data: ImportReply }) => void) | null
  onerror?: ((event: { message: string }) => void) | null
  terminate = vi.fn()
  constructor() { ControlledWorker.instances.push(this) }
  postMessage(data: ImportRequest) { this.posts.push(data) }
  complete() {
    replies = []; scope.onmessage!({ data: this.posts.at(-1)! })
    for (const data of replies) this.onmessage?.({ data })
  }
}
const setup = () => {
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate(); g.ctx(); return g
}
const bundle = (curved = true): DesignPackage => ({ version: 1, kind: 'design', name: '导入测试', roots: [1], designs: [{ id: 1, name: '导入测试', doc: {
  nextSeq: 5, ins: { text: 'ADEEF', layout: 'ring' }, shapes: [
    { id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 } },
    { id: 's2', seq: 2, prim: 'circle', p: { cx: 0, cy: 0, r: .7 } },
    { id: 's3', seq: 3, prim: 'arc', p: { x1: -.9, y1: 0, x2: .9, y2: 0, h: .9 } },
    ...(curved ? [{ id: 's4', seq: 4, prim: 'arc', p: { x1: .9, y1: 0, x2: -.9, y2: 0, h: .9 } }] : []),
  ],
} }] })
const prepare = (g: Game, raw: DesignImportSource): PreparedDesignImport => {
  replies = []; scope.onmessage!({ data: { snapshot: analysisSnapshot(g), bundle: raw, curves: g.curveScoreSnapshot() } })
  const done = replies.find(r => r.type === 'done')
  if (done?.type !== 'done') throw new Error(JSON.stringify(replies))
  return { ...done.prepared, analyses: replies.flatMap(r => r.type === 'result' ? [{ source: r.source, analysis: unpackPreview(r.preview) }] : []) }
}

it.each([true, false])('publishes exact analyses and curve eligibility before change listeners or tick read them (%s)', curved => {
  const g = setup(), raw = bundle(curved), before = JSON.stringify(g.state), prepared = prepare(g, raw)
  expect(JSON.stringify(g.state)).toBe(before)
  expect(prepared.analyses[0].analysis.curveQuality?.eligible).toBe(curved)
  const compute = vi.spyOn(g, 'curveQuality')
  g.bus.on('change', () => {
    for (const id of g.state.designOrder) expect(g.peekAnalysis(id)).toBeDefined()
    g.bestCurveP()
  })
  const id = g.importDesignBundle(raw, prepared).roots[0]
  g.tick(.1)
  expect(compute).not.toHaveBeenCalled()
  expect(!!g.state.flags['ability.subCurve']).toBe(curved)
  expect(g.peekCurveQuality(g.state.designs[id].doc)).toEqual(prepared.analyses[0].analysis.curveQuality)
  const reference = setup(), rid = reference.importDesignBundle(raw).roots[0]
  expect(g.bestCurveP()).toBe(reference.bestCurveP())
  expect(g.analysisFor(id)!.output).toEqual(reference.analysisFor(rid)!.output)
  expect(g.unityDesignOk()).toBe(reference.unityDesignOk())
})

it('rejects changed geometry context or ID allocation before publishing any imported drawing', () => {
  const g = setup(), prepared = prepare(g, bundle())
  g.createDesign('已有作品', emptyDoc())
  const before = JSON.stringify(g.state)
  expect(() => g.importDesignBundle(bundle(), prepared)).toThrow('Stale prepared')
  expect(JSON.stringify(g.state)).toBe(before)
  const updated = prepare(g, bundle()); g.state.upgrades['u.capacity'] = 1; g.invalidate()
  expect(() => g.importDesignBundle(bundle(), updated)).toThrow('Stale prepared')
  expect(g.state.designOrder).toHaveLength(1)
})

it('keeps a pending import invisible and uses the actual worker results when it completes', async () => {
  const g = setup(), progress = vi.fn(), controller = new AbortController()
  const pending = importDesignInBackground(g, bundle(), controller.signal, progress)
  expect(g.state.designOrder).toHaveLength(0)
  ControlledWorker.instances[0].complete()
  const result = await pending
  expect(result.count).toBe(1); expect(g.peekAnalysis(result.roots[0])).toBeDefined()
  expect(progress).toHaveBeenCalledWith({ index: 1, total: 1, phase: 'curve' })
  expect(ControlledWorker.instances[0].terminate).toHaveBeenCalledOnce()
})

it('cancels without publishing and clears the worker even if an old reply arrives', async () => {
  const g = setup(), controller = new AbortController(), before = JSON.stringify(g.state)
  const pending = importDesignInBackground(g, bundle(), controller.signal, () => {})
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  controller.abort(); await rejected
  expect(JSON.stringify(g.state)).toBe(before)
  expect(ControlledWorker.instances[0].onmessage).toBeNull()
  expect(ControlledWorker.instances[0].terminate).toHaveBeenCalledOnce()
})

it('refreshes a stale snapshot in the same worker and never accepts the old ID mapping', async () => {
  const g = setup(), pending = importDesignInBackground(g, bundle(), new AbortController().signal, () => {})
  const worker = ControlledWorker.instances[0]
  g.createDesign('期间新增', emptyDoc())
  worker.complete(); await Promise.resolve(); await Promise.resolve()
  expect(g.state.designOrder).toHaveLength(1); expect(worker.posts).toHaveLength(2)
  expect(ControlledWorker.instances).toHaveLength(1)
  worker.complete(); const imported = await pending
  expect(g.state.designs[imported.roots[0]].name).toBe('导入测试')
  expect(g.state.designOrder).toHaveLength(2)
})

it('reports an idle timeout without partial changes or a synchronous fallback', async () => {
  vi.useFakeTimers(); const g = setup(), compute = vi.spyOn(g, 'curveQuality')
  const pending = importDesignInBackground(g, bundle(), new AbortController().signal, () => {})
  const rejected = expect(pending).rejects.toThrow('timed out')
  await vi.advanceTimersByTimeAsync(ANALYSIS_IDLE_TIMEOUT); await rejected
  expect(g.state.designOrder).toHaveLength(0); expect(compute).not.toHaveBeenCalled()
  expect(ControlledWorker.instances[0].terminate).toHaveBeenCalledOnce()
})

it.each([true, false])('prepares legacy references without copying or remapping the existing library (resolved=%s)', resolved => {
  const g = setup(), leaf = g.createDesign('原子阵', bundle().designs[0].doc)
  const doc = { ...bundle().designs[0].doc, nextSeq: 6, shapes: [...bundle().designs[0].doc.shapes,
    { id: 's5', seq: 5, prim: 'sub', p: { did: resolved ? +leaf.slice(1) : 99, cx: 0, cy: 0, r: .3, rot: 0 } }] }
  const raw = { legacy: { name: '旧分享码', doc } }, prepared = prepare(g, raw), compute = vi.spyOn(g, 'curveQuality')
  g.bus.on('change', () => g.bestCurveP())
  const id = g.createDesign(raw.legacy.name, doc, prepared)
  g.tick(.1)
  expect(compute).not.toHaveBeenCalled()
  expect(g.state.designOrder).toEqual([leaf, id]); expect(g.state.designs[id].doc).toEqual(doc)
  expect(g.peekAnalysis(id)).toBeDefined()
})

it('rejects a stale prepared legacy import before allocating its ID', () => {
  const g = setup(), raw = { legacy: { name: '旧分享码', doc: bundle().designs[0].doc } }, prepared = prepare(g, raw)
  g.createDesign('期间新增', emptyDoc()); const before = JSON.stringify(g.state)
  expect(() => g.createDesign(raw.legacy.name, raw.legacy.doc, prepared)).toThrow('Stale prepared')
  expect(JSON.stringify(g.state)).toBe(before)
})

it('rejects replies for a replaced save without publishing into the new state', async () => {
  const g = setup(), pending = importDesignInBackground(g, bundle(), new AbortController().signal, () => {})
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  g.state = setup().state; const before = JSON.stringify(g.state)
  ControlledWorker.instances[0].complete(); await rejected
  expect(JSON.stringify(g.state)).toBe(before)
  expect(ControlledWorker.instances[0].terminate).toHaveBeenCalledOnce()
})

it('renews the idle watchdog when a long analysis reports its next phase', async () => {
  vi.useFakeTimers(); const g = setup(), progress = vi.fn()
  const pending = importDesignInBackground(g, bundle(), new AbortController().signal, progress)
  await vi.advanceTimersByTimeAsync(90_000)
  const worker = ControlledWorker.instances[0]
  worker.onmessage?.({ data: { type: 'progress', progress: { index: 1, total: 1, phase: 'curve' } } })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(worker.terminate).not.toHaveBeenCalled(); expect(g.state.designOrder).toHaveLength(0)
  worker.complete(); expect((await pending).count).toBe(1)
})
