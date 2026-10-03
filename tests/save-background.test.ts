import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { PreviewEngine } from '../src/ui/studio/preview'
import { prepareSave } from '../src/ui/studio/savePreview'
import type { SigilDoc } from '../src/core/sigil/types'

const holder = vi.hoisted(() => ({ game: undefined as unknown as Game, studio: {} as { designId?: string; doc: SigilDoc }, toast: vi.fn() }))
vi.mock('../src/ui/runtime', () => ({ get game() { return holder.game } }))
vi.mock('../src/ui/studio/studioStore', () => ({ useStudio: { getState: () => holder.studio } }))
vi.mock('../src/ui/store', () => ({ useUI: { getState: () => ({ toast: holder.toast }) } }))

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  postMessage = vi.fn()
  terminate = vi.fn()
  engine = new PreviewEngine()
  constructor() { FakeWorker.instances.push(this) }
  complete() {
    const request = this.postMessage.mock.calls.at(-1)![0]
    this.onmessage?.({ data: { type: 'analysis', ...this.engine.compute(request) } })
  }
  fail() { this.onerror?.() }
}
const circle = (r: number): SigilDoc => ({ nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r } }] })
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal('Worker', FakeWorker); FakeWorker.instances = []; holder.toast.mockClear()
  holder.game = new Game(); holder.studio = { designId: holder.game.createDesign('one', circle(.5)), doc: circle(.6) }
})
afterEach(() => { for (const worker of FakeWorker.instances) worker.fail(); vi.useRealTimers(); vi.unstubAllGlobals() })

it('prepares both baseline and current geometry without synchronous input-thread analysis', () => {
  const g = holder.game, s = holder.studio, done = vi.fn(), analyze = vi.spyOn(g, 'analyzeDoc')
  prepareSave(s.doc, s.designId, done); prepareSave(s.doc, s.designId, done)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(analyze).not.toHaveBeenCalled()
  const worker = FakeWorker.instances[0]
  worker.complete()
  expect(done).not.toHaveBeenCalled()
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  worker.complete()
  expect(done).toHaveBeenCalledTimes(1)
  expect(done.mock.calls[0][0].key).toBe(g.savedAnalysisKey(s.designId!))
  expect(g.draftAnalysis(s.doc, s.designId)).toBeDefined()
  expect(g.analyzeDoc(s.doc, s.designId)).toBe(g.draftAnalysis(s.doc, s.designId))
})

it('restarts on geometric capability changes while preserving the user save request', () => {
  const g = holder.game, s = holder.studio, done = vi.fn()
  prepareSave(s.doc, s.designId, done)
  g.state.upgrades['u.capacity'] = 1; g.invalidate()
  FakeWorker.instances[0].complete()
  expect(FakeWorker.instances).toHaveLength(2)
  expect(done).not.toHaveBeenCalled()
  FakeWorker.instances[1].complete(); FakeWorker.instances[1].complete()
  expect(done).toHaveBeenCalledTimes(1)
  expect(g.draftAnalysis(s.doc, s.designId)).toBeDefined()
})

it.each(['edit', 'replace'] as const)('discards an outdated save after %s', action => {
  const g = holder.game, s = holder.studio, done = vi.fn()
  prepareSave(s.doc, s.designId, done)
  if (action === 'edit') holder.studio = { ...s, doc: circle(.7) }
  else holder.game = new Game()
  FakeWorker.instances[0].complete()
  expect(done).not.toHaveBeenCalled()
  expect(g.draftAnalysis(s.doc, s.designId)).toBeUndefined()
  expect(FakeWorker.instances[0].terminate).toHaveBeenCalled()
})

it('reports a local timeout and allows an explicit fresh attempt', () => {
  const s = holder.studio, done = vi.fn()
  prepareSave(s.doc, s.designId, done); vi.advanceTimersByTime(30000)
  expect(done).not.toHaveBeenCalled()
  expect(holder.toast).toHaveBeenCalledWith({ tone: 'plain', titleKey: 'analysis.failed' })
  FakeWorker.instances[0].complete(); expect(done).not.toHaveBeenCalled()
  prepareSave(s.doc, s.designId, done)
  expect(FakeWorker.instances).toHaveLength(2)
  FakeWorker.instances[1].complete(); FakeWorker.instances[1].complete()
  expect(done).toHaveBeenCalledTimes(1)
})
