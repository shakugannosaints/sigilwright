import { afterEach, expect, it, vi } from 'vitest'
import { PngEncoder } from '../src/ui/sigil/pngEncoder'

class FakeWorker {
  static all: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.all.push(this) }
}
const blob = new Blob(['png'], { type: 'image/png' })
function setup() {
  vi.useFakeTimers(); vi.stubGlobal('Worker', FakeWorker); vi.stubGlobal('OffscreenCanvas', class {})
  const pixels = new Uint8ClampedArray(16), read = vi.fn(() => ({ data: pixels }))
  const canvas = { width: 2, height: 2, getContext: () => ({ getImageData: read }), toBlob: vi.fn((done: (blob: Blob) => void) => done(blob)) }
  return { canvas: canvas as unknown as HTMLCanvasElement, read, pixels, encoder: new PngEncoder() }
}
function reply(worker: FakeWorker) {
  const { seq } = worker.postMessage.mock.calls.at(-1)![0]
  worker.onmessage?.({ data: { seq, blob } })
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); FakeWorker.all = [] })

it('transfers only readback pixels, reuses its worker and releases it after idle', async () => {
  const { encoder, canvas, pixels } = setup()
  const first = encoder.encode(canvas), worker = FakeWorker.all[0]
  expect(worker.postMessage.mock.calls[0][1]).toEqual([pixels.buffer])
  reply(worker); expect(await first).toBe(blob); expect(canvas.toBlob).not.toHaveBeenCalled()
  const second = encoder.encode(canvas); expect(FakeWorker.all).toHaveLength(1)
  reply(worker); await second
  vi.advanceTimersByTime(30000); expect(worker.terminate).toHaveBeenCalledOnce()
})
it('falls back on worker failure and avoids retrying the unsupported path for each image', async () => {
  const { encoder, canvas } = setup()
  const first = encoder.encode(canvas), worker = FakeWorker.all[0]
  worker.onerror?.(); expect(await first).toBe(blob)
  expect(worker.terminate).toHaveBeenCalledOnce()
  await encoder.encode(canvas); expect(FakeWorker.all).toHaveLength(1); expect(canvas.toBlob).toHaveBeenCalledTimes(2)
})
it('cancels an in-flight worker without fallback or accepting late pixels', async () => {
  const { encoder, canvas } = setup(), abort = new AbortController()
  const first = encoder.encode(canvas, abort.signal), rejected = expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const old = FakeWorker.all[0]; abort.abort(); await rejected
  expect(old.terminate).toHaveBeenCalledOnce(); expect(canvas.toBlob).not.toHaveBeenCalled()
  const second = encoder.encode(canvas); reply(old); reply(FakeWorker.all[1]); expect(await second).toBe(blob)
})
it('times out to the original canvas and ignores the late encoded blob', async () => {
  const { encoder, canvas } = setup(), pending = encoder.encode(canvas), worker = FakeWorker.all[0]
  vi.advanceTimersByTime(10000); expect(await pending).toBe(blob); expect(canvas.toBlob).toHaveBeenCalledOnce()
  reply(worker); expect(worker.terminate).toHaveBeenCalledOnce()
})
it('avoids readback without worker capability, for oversized exports or pre-cancelled requests', async () => {
  const { encoder, canvas, read } = setup(); vi.stubGlobal('OffscreenCanvas', undefined)
  await encoder.encode(canvas); expect(read).not.toHaveBeenCalled(); expect(FakeWorker.all).toEqual([])
  vi.stubGlobal('OffscreenCanvas', class {}); canvas.width = canvas.height = 4096
  await encoder.encode(canvas); expect(read).not.toHaveBeenCalled()
  const abort = new AbortController(); abort.abort()
  await expect(encoder.encode(canvas, abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(canvas.toBlob).toHaveBeenCalledTimes(2)
})
