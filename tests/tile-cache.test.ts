import { afterEach, expect, it, vi } from 'vitest'
import { completedFrames, frameKey, FrameBitmapPool } from '../src/ui/sigil/tile-cache'
import { NestedTileClient } from '../src/ui/sigil/tile-client'
import { packNestedPaint } from '../src/ui/sigil/render'
import { buildNestedDrawing } from '../src/ui/sigil/nested'
import { tileLayout, type PaintRequest, type PaintStats, type TileMessage, type TileResponse } from '../src/ui/sigil/tile-plan'
import '../src/content'

const bitmap = (size = 10) => ({ width: size, height: size, close: vi.fn() }) as unknown as ImageBitmap
const stats: PaintStats = { paths: 60000, culled: 0, tiles: 1, pixels: 100, ms: 10, backend: 'webgl2' }
const request: PaintRequest = { plan: { cacheKey: 'scene', roots: [], definitions: [] }, view: { width: 10, height: 10, ox: 5, oy: 5, ppu: 4, dpr: 1 }, opacity: .55, stroke: 1, ink: '#e8c47a' }
afterEach(() => { completedFrames.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('bounds completed native frames by decoded bytes and closes evicted/replaced images', () => {
  const pool = new FrameBitmapPool(840, 2), a = bitmap(), b = bitmap(), c = bitmap()
  pool.set('a', { bitmap: a, stats }); pool.set('b', { bitmap: b, stats })
  expect(pool.get('a')?.bitmap).toBe(a)
  pool.set('c', { bitmap: c, stats })
  expect(b.close).toHaveBeenCalledOnce(); expect(a.close).not.toHaveBeenCalled()
  pool.set('a', { bitmap: bitmap(100), stats })
  expect(a.close).toHaveBeenCalledOnce(); expect(pool.get('a')).toBeUndefined()
  expect(pool.retainedBytes).toBeLessThanOrEqual(840)
  pool.clear(); expect(c.close).toHaveBeenCalledOnce(); expect(pool.retainedBytes).toBe(0)
})

it('keys frames by immutable referenced bodies, camera, DPI, style and backend', () => {
  const doc = { nextSeq: 2, shapes: [{ id: 'c', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .5 } }] }
  const root = [{ id: 'a', seq: 1, prim: 'sub', p: { did: 1, cx: 0, cy: 0, r: .8, rot: 0 } }]
  const pack = (body = doc) => packNestedPaint(buildNestedDrawing(root, () => body))
  expect(pack().cacheKey).toBe(pack().cacheKey)
  expect(pack(structuredClone(doc)).cacheKey).not.toBe(pack().cacheKey)
  const key = frameKey(request)
  for (const change of [{ ink: '#88cabc' }, { opacity: .3 }, { backend: 'canvas' as const }, { view: { ...request.view, ox: 5.5 } }, { view: { ...request.view, dpr: 2 } }, { plan: { ...request.plan, cacheKey: 'edited-child' } }])
    expect(frameKey({ ...request, ...change })).not.toBe(key)
  expect(frameKey({ ...request, plan: { roots: [], definitions: [] } })).toBeUndefined()
})

class Worker {
  static last: Worker
  onmessage?: (event: { data: TileResponse }) => void
  onerror?: (event: { message: string }) => void
  messages: TileMessage[] = []
  terminate = vi.fn()
  constructor() { Worker.last = this }
  postMessage(message: TileMessage) { this.messages.push(message) }
  reply(data: TileResponse) { this.onmessage?.({ data }) }
}

it('closes late cached clones after cancellation instead of uploading them to the next job', async () => {
  vi.stubGlobal('Worker', Worker)
  let release!: (bitmap: ImageBitmap) => void
  vi.stubGlobal('createImageBitmap', vi.fn(() => new Promise<ImageBitmap>(resolve => { release = resolve })))
  const original = bitmap(), copy = bitmap(), client = new NestedTileClient()
  completedFrames.set(frameKey(request)!, { bitmap: original, stats })
  const surface = client.attachSurface({ transferControlToOffscreen: () => ({}) } as unknown as HTMLCanvasElement)!
  const result = client.present(request, surface, undefined, () => {})
  const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' })
  client.cancel(); release(copy); await rejected; await Promise.resolve()
  expect(copy.close).toHaveBeenCalledOnce()
  expect(Worker.last.messages.filter(m => m.kind === 'render')).toHaveLength(0)
  expect(original.close).not.toHaveBeenCalled()
  client.dispose(); Worker.last.reply({ kind: 'disposed', id: 0 })
})

it('publishes completed frames before disposal and closes stale cache deliveries', async () => {
  vi.stubGlobal('Worker', Worker)
  const client = new NestedTileClient(), surface = client.attachSurface({ transferControlToOffscreen: () => ({}) } as unknown as HTMLCanvasElement)!
  const result = client.present(request, surface, undefined, () => {})
  const worker = Worker.last, job = worker.messages.find((m): m is Extract<TileMessage, { kind: 'render' }> => m.kind === 'render')!
  const image = bitmap(), stale = bitmap()
  worker.reply({ kind: 'cache', id: job.id, key: frameKey(request)!, bitmap: image, stats })
  worker.reply({ kind: 'done', id: job.id, stats }); await result
  expect(completedFrames.get(frameKey(request)!)?.bitmap).toBe(image)
  worker.reply({ kind: 'cache', id: job.id, key: frameKey(request)!, bitmap: stale, stats })
  expect(stale.close).toHaveBeenCalledOnce()
  client.dispose(); worker.reply({ kind: 'disposed', id: 0 })
  expect(tileLayout(request.view).pixels).toBe(100)
})
