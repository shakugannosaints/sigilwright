import { expect, it, vi } from 'vitest'

const jobs = vi.hoisted(() => ({ base: vi.fn(), compute: vi.fn(), hints: vi.fn(), passes: [] as number[] }))
vi.mock('../src/ui/studio/preview', () => ({ PreviewEngine: class {
  hintBase = jobs.base
  compute = jobs.compute
  hintSteps = jobs.hints
} }))

it('runs only diagnostic passes and supersedes old hints before their next pass', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('MessageChannel', undefined)
  let clock = 0
  const time = vi.spyOn(performance, 'now').mockImplementation(() => clock += 300)
  const worker = { onmessage: undefined as ((event: { data: { id: number } }) => Promise<void>) | undefined, postMessage: vi.fn() }
  vi.stubGlobal('self', worker)
  jobs.base.mockReturnValue({})
  jobs.hints.mockImplementation(function* ({ id }) { yield; jobs.passes.push(id); yield; return [] })
  try {
    (await import('../src/ui/studio/hints.worker')).installHintsWorker()
    const old = worker.onmessage!({ data: { id: 1 } })
    const latest = worker.onmessage!({ data: { id: 2 } })
    await vi.runAllTimersAsync()
    await Promise.all([old, latest])
    expect(jobs.passes).toEqual([2]); expect(jobs.compute).not.toHaveBeenCalled()
    expect(worker.postMessage.mock.calls.filter(([reply]) => reply.type === 'hints').map(([reply]) => reply.id)).toEqual([2])
    expect(worker.postMessage.mock.calls.some(([reply]) => reply.type === 'analysis')).toBe(false)
    expect(worker.postMessage.mock.calls.some(([reply]) => reply.type === 'progress')).toBe(true)
  } finally { time.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers() }
})
