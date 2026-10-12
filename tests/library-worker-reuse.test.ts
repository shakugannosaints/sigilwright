import { expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { serialize } from '../src/core/save/save'
import { summariesFor } from '../src/ui/blueprint/librarySummaries'

it('tags batches and retains valid sub-bodies across actual library Worker snapshots', async () => {
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate()
  const leaf = g.createDesign('leaf', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc)
  const parent = g.createDesign('parent', addShape(emptyDoc(), 'sub', { did: Number(leaf.slice(1)), cx: 0, cy: 0, r: .8, rot: 0 }).doc)
  const worker = { onmessage: undefined as undefined | ((event: { data: unknown }) => void), postMessage: vi.fn() }
  vi.stubGlobal('self', worker)
  const rule = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
  try {
    (await import('../src/ui/blueprint/library.worker')).installLibraryWorker()
    const run = (seq: number) => worker.onmessage!({ data: { seq, snapshot: serialize(g.state),
      requests: [{ id: parent, key: summariesFor(g).key(g, parent) }] } })
    run(1)
    const first = worker.postMessage.mock.calls.find(([value]) => value.results)?.[0]
    expect(first.seq).toBe(1); expect(first.done).toBe(true)
    expect(first.results[0].preview).toBeUndefined()
    rule.mockClear(); worker.postMessage.mockClear()
    g.createDesign('unrelated', emptyDoc()); run(2)
    expect(rule.mock.calls.filter(([f]) => f.shapes.some(s => s.prim === 'tri'))).toHaveLength(0)
    const second = worker.postMessage.mock.calls.find(([value]) => value.results)?.[0]
    expect(second.seq).toBe(2); expect(second.results[0].analysis).toEqual(first.results[0].analysis)
    g.saveDesign(leaf, addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .5, rot: 0 }).doc)
    rule.mockClear(); worker.postMessage.mockClear(); run(3)
    expect(rule).toHaveBeenCalled()
    const revised = worker.postMessage.mock.calls.find(([value]) => value.results)?.[0]
    expect(revised.results[0].analysis).not.toEqual(first.results[0].analysis)
  } finally { vi.unstubAllGlobals(); vi.restoreAllMocks() }
})
