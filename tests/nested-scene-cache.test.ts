import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NestedTileClient } from '../src/ui/sigil/tile-client'
import type { PaintPath, PaintPlan, PaintStats, TileMessage, TileRequest, TileResponse } from '../src/ui/sigil/tile-plan'

const view = { width: 20, height: 20, ox: 10, oy: 10, ppu: 5, dpr: 1 }
const stats: PaintStats = { paths: 0, culled: 0, tiles: 0, pixels: 400, ms: 1 }
const path = (d: string): PaintPath => ({ d, fade: null })
const plan = (...paths: PaintPath[]): PaintPlan => ({
  roots: [{ id: 'root', ref: 'a', c: { x: 0, y: 0 }, r: 1, rot: 0 }],
  definitions: [{ key: 'a', depth: 0, paths, extent: 1, children: [] }],
})
const settings = { view, ink: '#e8c47a', opacity: .55, stroke: 1 }
beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

class FakeWorker {
  static last: FakeWorker
  onmessage?: (event: { data: TileResponse }) => void
  onerror?: (event: ErrorEvent) => void
  messages: TileMessage[] = []
  failPost = false
  terminate = vi.fn()
  constructor() { FakeWorker.last = this }
  postMessage(message: TileMessage) {
    if (this.failPost && message.kind === 'render') throw new Error('Cannot clone scene')
    this.messages.push(message)
  }
  renders() { return this.messages.filter((m): m is TileRequest => m.kind === 'render') }
  finish() { this.onmessage?.({ data: { kind: 'done', id: this.renders().at(-1)!.id, stats } }) }
}
const workerError = (message: string) => Object.assign(new Event('error', { cancelable: true }), { message }) as ErrorEvent

describe('resident scene client protocol', () => {
  it('presents on a transferred surface and acknowledges disposal before terminating', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), offscreen = {} as OffscreenCanvas
    const canvas = { transferControlToOffscreen: vi.fn(() => offscreen) } as unknown as HTMLCanvasElement
    const surface = client.attachSurface(canvas)!, worker = FakeWorker.last, consume = vi.fn()
    expect(worker.messages[0]).toEqual({ kind: 'surface', id: surface, canvas: offscreen })
    const result = client.present({ ...settings, plan: plan() }, surface, undefined, consume)
    const request = worker.renders().at(-1)!
    expect(request).toMatchObject({ transport: 'surface', surface })
    worker.onmessage?.({ data: { kind: 'presented', id: request.id, tile: { x: 0, y: 0, width: 20, height: 20, pixelsW: 20, pixelsH: 20 } } })
    expect(consume).toHaveBeenCalledOnce()
    worker.finish(); await result
    client.releaseSurface(surface); client.dispose()
    expect(worker.terminate).not.toHaveBeenCalled()
    const stale = { close: vi.fn() } as unknown as ImageBitmap
    worker.onmessage?.({ data: { kind: 'tile', id: request.id, tile: { x: 0, y: 0, width: 20, height: 20, pixelsW: 20, pixelsH: 20 }, bitmap: stale } })
    expect(stale.close).toHaveBeenCalledOnce()
    worker.onmessage?.({ data: { kind: 'disposed', id: 0 } })
    expect(worker.terminate).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1000)
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
  it('streams transferable tiles before completion and closes their owned pixels', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), consume = vi.fn(), result = client.paint({ ...settings, plan: plan() }, consume)
    const worker = FakeWorker.last, id = worker.renders().at(-1)!.id
    expect(worker.renders().at(-1)?.transport).toBe('bitmap')
    const bitmap = { close: vi.fn() } as unknown as ImageBitmap
    const tile = { x: 0, y: 0, width: 20, height: 20, pixelsW: 20, pixelsH: 20 }
    worker.onmessage?.({ data: { kind: 'tile', id, tile, bitmap } })
    expect(consume).toHaveBeenCalledWith(tile, bitmap)
    expect(bitmap.close).toHaveBeenCalledOnce()
    worker.finish(); await expect(result).resolves.toEqual(stats); client.dispose()
  })

  it('closes stale bitmaps, and rejects a failed consumer without accepting later pixels', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), consume = vi.fn(() => { throw new Error('Canvas failed') })
    const first = client.paint({ ...settings, plan: plan() }, consume), checked = expect(first).rejects.toThrow('Canvas failed')
    const worker = FakeWorker.last, id = worker.renders().at(-1)!.id
    const tile = { x: 0, y: 0, width: 20, height: 20, pixelsW: 20, pixelsH: 20 }
    const one = { close: vi.fn() } as unknown as ImageBitmap, late = { close: vi.fn() } as unknown as ImageBitmap
    worker.onmessage?.({ data: { kind: 'tile', id: id - 1, tile, bitmap: late } })
    expect(late.close).toHaveBeenCalledOnce(); expect(consume).not.toHaveBeenCalled()
    worker.onmessage?.({ data: { kind: 'tile', id, tile, bitmap: one } }); await checked
    expect(one.close).toHaveBeenCalledOnce()
    worker.onmessage?.({ data: { kind: 'tile', id, tile, bitmap: late } })
    expect(late.close).toHaveBeenCalledTimes(2); expect(consume).toHaveBeenCalledOnce(); client.dispose()
  })

  it('uploads only changed plan identities, including a return to an older plan', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), worker = FakeWorker.last, first = plan(path('M0 0L1 1'))
    const render = async (p: PaintPlan, ox = 10) => {
      const result = client.render({ ...settings, plan: p, view: { ...view, ox } })
      worker.finish(); await result
      return worker.renders().at(-1)!
    }
    const one = await render(first), two = await render(first, 12)
    expect(one.plan).toBe(first)
    expect(two).not.toHaveProperty('plan')
    expect(two.sceneId).toBe(one.sceneId)
    expect(two.view.ox).toBe(12)
    const replacement = structuredClone(first), three = await render(replacement), four = await render(first)
    expect(three.plan).toBe(replacement); expect(three.sceneId).not.toBe(two.sceneId)
    expect(four.plan).toBe(first); expect(four.sceneId).not.toBe(three.sceneId)
    client.dispose()
  })

  it('keeps the scene through cancellation and ignores stale responses and handlers', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), worker = FakeWorker.last, p = plan(path('M0 0L1 1'))
    const first = client.render({ ...settings, plan: p }), firstCheck = expect(first).rejects.toMatchObject({ name: 'AbortError' })
    const oldId = worker.renders()[0].id, oldError = worker.onerror
    const second = client.render({ ...settings, plan: p, view: { ...view, ppu: 9 } })
    await firstCheck
    expect(worker.renders()[1]).not.toHaveProperty('plan')
    oldError?.(workerError('Late error from replaced handler'))
    worker.onmessage?.({ data: { kind: 'error', id: oldId, message: 'Old task' } })
    worker.finish(); await expect(second).resolves.toMatchObject({ stats })
    const abort = new AbortController(), third = client.render({ ...settings, plan: p }, abort.signal)
    const thirdCheck = expect(third).rejects.toMatchObject({ name: 'AbortError' })
    abort.abort(); await thirdCheck
    const fourth = client.render({ ...settings, plan: p }); expect(worker.renders().at(-1)).not.toHaveProperty('plan')
    worker.finish(); await fourth
    client.dispose()
  })

  it('does not mark failed uploads as resident and cleans up timeout after posting fails', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), worker = FakeWorker.last, p = plan(path('M0 0L1 1'))
    worker.failPost = true
    await expect(client.render({ ...settings, plan: p }, undefined, 100)).rejects.toThrow('Cannot clone scene')
    await vi.advanceTimersByTimeAsync(100)
    expect(worker.terminate).not.toHaveBeenCalled()
    worker.failPost = false
    const result = client.render({ ...settings, plan: p })
    expect(worker.renders().at(-1)!.plan).toBe(p); worker.finish(); await result
    const failure = client.render({ ...settings, plan: p }), checked = expect(failure).rejects.toThrow('Worker failed')
    worker.onerror?.(workerError('Worker failed')); await checked
    const retried = client.render({ ...settings, plan: p })
    expect(worker.renders().at(-1)!.plan).toBe(p); worker.finish(); await retried
    client.dispose()
  })

  it('terminates on timeout and rejects later use of the terminated client', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), worker = FakeWorker.last, request = { ...settings, plan: plan() }
    const result = client.render(request, undefined, 100), checked = expect(result).rejects.toThrow('Drawing timed out')
    await vi.advanceTimersByTimeAsync(100); await checked
    expect(worker.terminate).toHaveBeenCalledOnce()
    await expect(client.render(request)).rejects.toThrow('Drawing worker unavailable')
    client.dispose()
  })

  it('never treats a pre-aborted request as an uploaded scene', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const client = new NestedTileClient(), worker = FakeWorker.last, p = plan(path('M0 0L1 1'))
    const abort = new AbortController(); abort.abort()
    await expect(client.render({ ...settings, plan: p }, abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(worker.renders()).toHaveLength(0)
    const result = client.render({ ...settings, plan: p })
    expect(worker.renders()[0].plan).toBe(p); worker.finish(); await result
    client.dispose()
  })
})

async function mockPainter() {
  vi.resetModules()
  const host: { onmessage?: (event: { data: TileMessage }) => void; postMessage: ReturnType<typeof vi.fn> } = { postMessage: vi.fn() }
  const compiled: string[] = [], strokes: { d: string; ink: unknown; opacity: number; width: number; fill: boolean }[] = []
  class FakePath { constructor(readonly d: string) { compiled.push(d); if (d === 'invalid') throw new Error('Invalid path') } }
  class Context {
    strokeStyle: unknown = '#000000'; fillStyle: unknown = '#000000'; globalAlpha = 1; lineWidth = 1
    setTransform() {}; resetTransform() {}; clearRect() {}; setLineDash() {}; drawImage() {}
    createRadialGradient() { return { addColorStop() {} } }
    stroke(p: FakePath) { strokes.push({ d: p.d, ink: this.strokeStyle, opacity: this.globalAlpha, width: this.lineWidth, fill: false }) }
    fill(p: FakePath) { strokes.push({ d: p.d, ink: this.fillStyle, opacity: this.globalAlpha, width: this.lineWidth, fill: true }) }
  }
  let encode: (() => Promise<Blob>) | undefined
  const canvases: Canvas[] = [], bitmaps: ImageBitmap[] = []
  class Canvas {
    context = new Context()
    constructor(public width: number, public height: number) { canvases.push(this) }
    getContext() { return this.context }
    convertToBlob() { return encode?.() ?? Promise.resolve(new Blob(['png'], { type: 'image/png' })) }
    transferToImageBitmap() { const bitmap = { close: vi.fn() } as unknown as ImageBitmap; bitmaps.push(bitmap); return bitmap }
  }
  vi.stubGlobal('self', host); vi.stubGlobal('Path2D', FakePath); vi.stubGlobal('OffscreenCanvas', Canvas)
  await import('../src/ui/sigil/nested.worker')
  const send = (message: TileMessage) => host.onmessage!({ data: message })
  const responses = () => host.postMessage.mock.calls.map(([response]) => response as TileResponse)
  const render = async (id: number, sceneId: number, p?: PaintPlan, ox = 10) => {
    send({ ...settings, kind: 'render', id, sceneId, ...(p ? { plan: p } : {}), view: { ...view, ox } })
    await vi.runAllTimersAsync()
    return responses().find((r): r is Extract<TileResponse, { kind: 'done' }> => r.kind === 'done' && r.id === id)
  }
  return { send, render, responses, compiled, strokes, canvases, bitmaps, post: host.postMessage, surface: () => new Canvas(20, 20) as unknown as OffscreenCanvas, setEncoder: (next?: () => Promise<Blob>) => { encode = next } }
}

describe('resident scene worker drawing', () => {
  it('releases a completed cache bitmap when transfer fails without failing the displayed frame', async () => {
    const worker = await mockPainter(), bitmap = { close: vi.fn() } as unknown as ImageBitmap
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap))
    worker.post.mockImplementation((response: TileResponse) => { if (response.kind === 'cache') throw new Error('Transfer failed') })
    const drawing = plan(path('M0 0L1 1'))
    drawing.roots = Array.from({ length: 50001 }, (_, i) => ({ id: `${i}`, ref: 'a', c: { x: 100, y: 100 }, r: 1, rot: 0 }))
    worker.send({ kind: 'surface', id: 20, canvas: worker.surface() })
    worker.send({ ...settings, kind: 'render', id: 1, sceneId: 1, plan: drawing, cacheKey: 'large', backend: 'canvas', transport: 'surface', surface: 20 })
    await vi.runAllTimersAsync()
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(worker.responses().some(r => r.kind === 'done' && r.id === 1)).toBe(true)
    expect(worker.responses().some(r => r.kind === 'error')).toBe(false)
  })
  it('closes cache transfers rejected for a missing scene or superseded while pending', async () => {
    const worker = await mockPainter(), missing = { close: vi.fn() } as unknown as ImageBitmap
    const stats = { paths: 1, culled: 0, tiles: 1, pixels: 400, ms: 0 }
    worker.send({ ...settings, kind: 'render', id: 1, sceneId: 999, cached: { bitmap: missing, stats } })
    expect(missing.close).toHaveBeenCalledOnce()
    worker.send({ ...settings, kind: 'render', id: 2, sceneId: 1, plan: plan(path('M0 0L1 1')) })
    const pending = { close: vi.fn() } as unknown as ImageBitmap
    worker.send({ ...settings, kind: 'render', id: 3, sceneId: 1, cached: { bitmap: pending, stats } })
    worker.send({ kind: 'cancel', id: 4 })
    await vi.runAllTimersAsync()
    expect(pending.close).toHaveBeenCalledOnce()
    expect(worker.responses().some(r => r.kind === 'done' && r.id === 3)).toBe(false)
  })
  it('paints transferred surfaces without image delivery and releases backing stores', async () => {
    const worker = await mockPainter(), first = worker.surface(), second = worker.surface()
    worker.setEncoder(() => { throw new Error('PNG encoding must not run') })
    worker.send({ kind: 'surface', id: 20, canvas: first })
    worker.send({ ...settings, kind: 'render', id: 1, sceneId: 1, plan: plan(path('M0 0L1 1')), transport: 'surface', surface: 20 })
    await vi.runAllTimersAsync()
    expect(worker.responses().some(r => r.kind === 'presented' && r.id === 1)).toBe(true)
    expect(worker.responses().some(r => r.kind === 'tile')).toBe(false)
    expect(worker.bitmaps).toHaveLength(0)
    worker.send({ kind: 'surface', id: 21, canvas: second })
    worker.send({ ...settings, kind: 'render', id: 2, sceneId: 1, transport: 'surface', surface: 21, previousSurface: 20, view: { ...view, ox: 12 } })
    await vi.runAllTimersAsync()
    worker.send({ kind: 'release', id: 20 })
    expect(first.width).toBe(0)
    expect(second.width).toBeGreaterThan(0)
    worker.send({ kind: 'dispose', id: 9 })
    expect(second.width).toBe(0)
    expect(worker.responses().at(-1)).toEqual({ kind: 'disposed', id: 9 })
  })
  it('transfers the rendered tile without invoking the PNG encoder', async () => {
    const worker = await mockPainter()
    worker.setEncoder(() => { throw new Error('PNG encoding must not run') })
    worker.send({ ...settings, kind: 'render', id: 1, sceneId: 1, plan: plan(path('M0 0L1 1')), transport: 'bitmap' })
    await vi.runAllTimersAsync()
    expect(worker.bitmaps).toHaveLength(1)
    expect(worker.responses().some(r => r.kind === 'done' && r.id === 1)).toBe(true)
    expect(worker.responses().some(r => r.kind === 'tile' && 'bitmap' in r && r.bitmap === worker.bitmaps[0])).toBe(true)
    expect(worker.canvases.every(c => c.width === 0 && c.height === 0)).toBe(true)
  })
  it('scales only exhibition strokes while preserving editor screen-space widths', async () => {
    const worker = await mockPainter(), d = 'M0 0L1 1'
    const p = plan({ ...path(d), width: 2 }, { ...path(d), width: 2, scalingStroke: true })
    p.roots[0].r = .1
    await worker.render(1, 1, p)
    expect(worker.strokes[0].width).toBeCloseTo(2 / (view.ppu * .1))
    expect(worker.strokes[1].width).toBeCloseTo(2 / view.ppu)
    expect(worker.strokes[0].width / worker.strokes[1].width).toBeCloseTo(10)
  })

  it('shares path compilation while keeping duplicate strokes and their individual styling', async () => {
    const worker = await mockPainter(), d = 'M0 0L1 1'
    const p = plan({ ...path(d), ink: '#123456', opacity: .2, width: 2 }, { ...path(d), fill: '#abcdef', opacity: .8 })
    const first = await worker.render(1, 1, p), second = await worker.render(2, 1, undefined, 13)
    expect(worker.compiled).toEqual([d])
    expect(first?.stats.compiledPaths).toBe(1); expect(second?.stats.compiledPaths).toBe(0)
    expect(first?.stats.paths).toBe(2); expect(second?.stats.paths).toBe(2)
    expect(worker.strokes.slice(0, 2)).toMatchObject([
      { d, ink: '#123456', opacity: .2, width: 2 / view.ppu, fill: false },
      { d, ink: '#abcdef', opacity: .8, fill: true },
    ])
    expect(worker.strokes.slice(2)).toEqual(worker.strokes.slice(0, 2))
    expect(worker.canvases.every(c => c.width === 0 && c.height === 0)).toBe(true)
  })

  it('reuses overlapping strings and evicts strings absent from a replacement scene', async () => {
    const worker = await mockPainter(), a = 'M0 0L1 1', b = 'M0 0L1 0', c = 'M0 0L0 1'
    expect((await worker.render(1, 1, plan(path(a), path(b))))?.stats.compiledPaths).toBe(2)
    expect((await worker.render(2, 2, plan(path(b), path(c))))?.stats.compiledPaths).toBe(1)
    expect((await worker.render(3, 3, plan(path(a))))?.stats.compiledPaths).toBe(1)
    expect(worker.compiled).toEqual([a, b, c, a])
    expect(worker.strokes.map(s => s.d)).toEqual([a, b, b, c, a])
  })

  it('replaces queued scenes during PNG encoding and never publishes the stale frame', async () => {
    const worker = await mockPainter(), a = plan(path('M0 0L1 1')), b = plan(path('M0 0L1 0')), c = plan(path('M0 0L0 1'))
    let release!: (blob: Blob) => void
    worker.setEncoder(() => new Promise<Blob>(resolve => { release = resolve }))
    worker.send({ ...settings, kind: 'render', id: 1, sceneId: 1, plan: a })
    worker.send({ kind: 'cancel', id: 2 })
    worker.send({ ...settings, kind: 'render', id: 3, sceneId: 2, plan: b })
    worker.send({ ...settings, kind: 'render', id: 4, sceneId: 3, plan: c })
    // The camera request must keep scene 3 even though its upload job is skipped.
    worker.send({ ...settings, kind: 'render', id: 5, sceneId: 3, view: { ...view, ox: 12 } })
    worker.setEncoder(); release(new Blob(['old']))
    await vi.runAllTimersAsync()
    expect(worker.responses().map(r => [r.kind, r.id])).toEqual([['tile', 5], ['done', 5]])
    expect(worker.compiled).toEqual(['M0 0L1 1', 'M0 0L0 1'])
    expect(worker.canvases.every(canvas => canvas.width === 0 && canvas.height === 0)).toBe(true)
  })

  it('retains a cancelled scene and reports missing scenes and path failures', async () => {
    const worker = await mockPainter(), p = plan(path('M0 0L1 1'))
    await worker.render(1, 1, p)
    worker.send({ kind: 'cancel', id: 2 })
    expect((await worker.render(3, 1))?.stats.compiledPaths).toBe(0)
    await worker.render(4, 9)
    expect(worker.responses().at(-1)).toMatchObject({ kind: 'error', id: 4, message: 'Missing drawing scene' })
    await worker.render(5, 2, plan(path('invalid')))
    expect(worker.responses().at(-1)).toMatchObject({ kind: 'error', id: 5, message: expect.stringContaining('Invalid path') })
    expect((await worker.render(6, 3, p))?.stats.compiledPaths).toBe(1)
  })

  it('drops unused paths when a replacement is cancelled before it paints', async () => {
    const worker = await mockPainter(), old = plan(path('M0 0L1 1'))
    let release!: (blob: Blob) => void
    worker.setEncoder(() => new Promise<Blob>(resolve => { release = resolve }))
    worker.send({ ...settings, kind: 'render', id: 1, sceneId: 1, plan: old })
    worker.send({ ...settings, kind: 'render', id: 2, sceneId: 2, plan: plan(path('M0 0L0 1')) })
    worker.send({ kind: 'cancel', id: 3 })
    worker.setEncoder(); release(new Blob(['cancelled']))
    await vi.runAllTimersAsync()
    expect(worker.responses()).toEqual([])
    expect((await worker.render(4, 3, old))?.stats.compiledPaths).toBe(1)
    expect(worker.compiled).toEqual(['M0 0L1 1', 'M0 0L1 1'])
  })
})
