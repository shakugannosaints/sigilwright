import { expect, it, vi } from 'vitest'

const jobs = vi.hoisted(() => ({ compute: vi.fn(), hintSteps: vi.fn(), passes: [] as number[] }))
vi.mock('../src/ui/studio/preview', async importOriginal => ({ ...await importOriginal<typeof import('../src/ui/studio/preview')>(), PreviewEngine: class {
  compute = jobs.compute;
  // eslint-disable-next-line require-yield -- Cached previews complete the generator immediately.
  *computeSteps(request: unknown) { return jobs.compute(request) }
  hintSteps = jobs.hintSteps
} }))

it('lets a new analysis supersede old diagnostic passes before their next full scan', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('MessageChannel', undefined)
  let clock = 0
  const time = vi.spyOn(performance, 'now').mockImplementation(() => clock += 10)
  const worker = { onmessage: undefined as undefined | ((event: { data: { id: number } }) => void), postMessage: vi.fn() }
  vi.stubGlobal('self', worker)
  jobs.compute.mockImplementation(({ id }) => ({ id, analysis: {}, points: { xy: new Float64Array(), offsets: new Uint32Array(), ids: new Uint32Array() } }))
  jobs.hintSteps.mockImplementation(function* ({ id }) { yield; jobs.passes.push(id); yield; return [] })
  try {
    (await import('../src/ui/studio/analysis.worker')).installAnalysisWorker()
    await worker.onmessage!({ data: { id: 1 } })
    await vi.runOnlyPendingTimersAsync()
    await worker.onmessage!({ data: { id: 2 } })
    await vi.runAllTimersAsync()
    expect(jobs.passes).toEqual([2])
    expect(worker.postMessage.mock.calls.map(([reply]) => [reply.type, reply.id])).toEqual([
      ['analysis', 1], ['analysis', 2], ['hints', 2],
    ])
  } finally { time.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers() }
})
