import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import type { SigilDoc } from '../src/core/sigil/types'
import { buildNestedDrawing } from '../src/ui/sigil/nested'
import { packNestedPaint, rayFadeRange, STUDIO_RAY_FADE } from '../src/ui/sigil/render'
import { compose, expandedPaths, IDENTITY, intersectsTile, MAX_FRAME_PIXELS, tileLayout, type PaintPlan, type TileResponse } from '../src/ui/sigil/tile-plan'
import { NestedTileClient } from '../src/ui/sigil/tile-client'

describe('direct nested drawing', () => {
  it('composes offset, scale and rotation without changing geometry', () => {
    const t = compose(compose(IDENTITY, { id: 'a', ref: 'd1', c: { x: .3, y: -.2 }, r: .5, rot: Math.PI / 2 }),
      { id: 'b', ref: 'd2', c: { x: .2, y: .4 }, r: .3, rot: -Math.PI / 2 })
    expect(t.x).toBeCloseTo(.1); expect(t.y).toBeCloseTo(-.1)
    expect(t.a).toBeCloseTo(.15); expect(t.b).toBeCloseTo(0)
  })
  it('packs the original paths and preserves the existing guide/cycle cutoff', () => {
    const d: SigilDoc = { nextSeq: 4, shapes: [
      { id: 'c', seq: 1, prim: 'circle', p: { cx: .1, cy: .2, r: .4 } },
      { id: 'g', seq: 2, prim: 'circle', p: { cx: 0, cy: 0, r: 10 }, guide: true },
      { id: 's', seq: 3, prim: 'sub', p: { cx: 2, cy: 0, r: .3, rot: 0, did: 1 } },
    ] }
    const before = JSON.stringify(d)
    const packed = packNestedPaint(buildNestedDrawing([d.shapes[2]], id => id === 'd1' ? d : undefined))
    expect(packed.definitions).toHaveLength(1)
    expect(packed.definitions[0].children).toHaveLength(0)
    expect(packed.definitions[0].paths).toHaveLength(2)
    expect(packed.definitions[0].extent).toBeLessThan(3)
    expect(packed.definitions[0].paths[0].d).toContain('a0.4,0.4 ')
    expect(JSON.stringify(d)).toBe(before)
  })
  it('counts an enormous DAG without expanding all of its instances', () => {
    const uses = (ref: string) => Array.from({ length: 100 }, (_, i) => ({ id: String(i), ref, r: .5, rot: 0, c: { x: 0, y: 0 } }))
    const plan: PaintPlan = { roots: uses('a'), definitions: ['a','b','c','d'].map((key, i, keys) => ({ key, depth: i, paths: [{ d: 'M0 0L1 1', fade: null }], extent: 1, children: i < 3 ? uses(keys[i + 1]) : [] })) }
    expect(expandedPaths(plan, 1200)).toBe(1201)
    expect(expandedPaths(plan, 200_000_000)).toBe(101_010_100)
  })
  it('keeps the beginning of a ray outside the ward and its full radial fade', () => {
    const f = rayFadeRange([{ t: 'ray', o: { x: 3, y: 0 }, d: { x: 1, y: 0 } }], STUDIO_RAY_FADE)!
    expect(f.from).toBeCloseTo(3.3); expect(f.to).toBeCloseTo(3.85)
    expect(rayFadeRange([{ t: 'circle', c: { x: 0, y: 0 }, r: 1 }], STUDIO_RAY_FADE)).toBeNull()
  })
  it('culls only complete offscreen bounds, including thin stroke padding', () => {
    const v = { width: 512, height: 512, ox: 256, oy: 256, ppu: 100, dpr: 1 }
    const tile = tileLayout(v).tiles[0]
    expect(intersectsTile({ ...IDENTITY, x: -3.57 }, 1, v, tile)).toBe(true)
    expect(intersectsTile({ ...IDENTITY, x: -3.61 }, 1, v, tile)).toBe(false)
    expect(intersectsTile({ a: 0, b: .5, x: 0, y: 0 }, 1, v, tile)).toBe(true)
  })
  it.each([[390,844,3], [1366,768,1.25], [1920,1080,2], [7680,4320,4]])('covers %sx%s at DPR %s within the fixed frame budget', (width, height, dpr) => {
    const { tiles, pixels, ratio } = tileLayout({ width, height, dpr, ppu: 300, ox: width / 2, oy: height / 2 })
    expect(pixels).toBeLessThanOrEqual(MAX_FRAME_PIXELS)
    expect(tiles.reduce((n, t) => n + t.pixelsW * t.pixelsH, 0)).toBe(pixels)
    expect(Math.max(...tiles.map(t => t.x + t.width))).toBeGreaterThanOrEqual(width)
    expect(Math.max(...tiles.map(t => t.y + t.height))).toBeGreaterThanOrEqual(height)
    expect(ratio).toBeLessThanOrEqual(2)
    expect(tiles.every(t => t.pixelsW <= 512 && t.pixelsH <= 512)).toBe(true)
  })
})

afterEach(() => vi.unstubAllGlobals())
it('contains native drawing Worker errors, including replies after a job settled', async () => {
  let worker: FakeWorker
  class FakeWorker {
    onerror?: (event: ErrorEvent) => void
    postMessage() {}
    terminate() {}
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
    constructor() { worker = this }
  }
  vi.stubGlobal('Worker', FakeWorker)
  const client = new NestedTileClient()
  const request = { plan: { roots: [], definitions: [] }, view: { width: 10, height: 10, ox: 5, oy: 5, ppu: 3, dpr: 1 }, ink: '#ffffff', opacity: 1, stroke: 1 }
  const waiting = client.render(request), checked = expect(waiting).rejects.toThrow('Drawing unavailable')
  const error = () => Object.assign(new Event('error', { cancelable: true }), { message: 'Drawing unavailable' }) as ErrorEvent
  const first = error(); worker!.onerror!(first)
  await checked
  expect(first.defaultPrevented).toBe(true)
  const late = error(); worker!.onerror!(late)
  expect(late.defaultPrevented).toBe(true)
  client.dispose()
})

it('handles a drawing Worker load failure before the debounced first request', async () => {
  let worker: FakeWorker
  class FakeWorker {
    onerror?: (event: ErrorEvent) => void
    postMessage = vi.fn()
    terminate = vi.fn()
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
    constructor() { worker = this }
  }
  vi.stubGlobal('Worker', FakeWorker)
  const client = new NestedTileClient()
  const event = Object.assign(new Event('error', { cancelable: true }), { message: 'Drawing module failed to load' }) as ErrorEvent
  worker!.onerror!(event)
  expect(event.defaultPrevented).toBe(true)
  expect(worker!.terminate).toHaveBeenCalledOnce()
  const canvas = { transferControlToOffscreen: vi.fn() } as unknown as HTMLCanvasElement
  expect(() => client.attachSurface(canvas)).toThrow('Drawing module failed to load')
  expect(canvas.transferControlToOffscreen).not.toHaveBeenCalled()
  await expect(client.render({ plan: { roots: [], definitions: [] }, view: { width: 10, height: 10, ox: 5, oy: 5, ppu: 3, dpr: 1 }, ink: '#ffffff', opacity: 1, stroke: 1 })).rejects.toThrow('Drawing module failed to load')
  expect(worker!.postMessage).not.toHaveBeenCalled()
  client.dispose()
})

it('terminates a stuck painter without affecting the caller event loop', async () => {
  vi.useFakeTimers()
  let terminated=false
  class StuckWorker { postMessage() {} terminate(){terminated=true} }
  vi.stubGlobal('Worker',StuckWorker)
  const client=new NestedTileClient()
  const request={plan:{roots:[],definitions:[]},view:{width:10,height:10,ox:5,oy:5,ppu:3,dpr:1},ink:'#e8c47a',opacity:1,stroke:1}
  const waiting=client.render(request,undefined,100), checked=expect(waiting).rejects.toThrow('Drawing timed out')
  await vi.advanceTimersByTimeAsync(100);await checked
  expect(terminated).toBe(true);client.dispose();vi.useRealTimers()
})
it('cancels superseded and aborted jobs, rejects stale results and terminates its Worker', async () => {
  let worker: FakeWorker
  class FakeWorker {
    onmessage?: (e: { data: TileResponse }) => void
    onerror?: (e: ErrorEvent) => void
    messages: { id: number; kind: string }[] = []
    terminated = false
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
    constructor() { worker = this }
    postMessage(message: { id: number; kind: string }) { this.messages.push(message) }
    terminate() { this.terminated = true }
  }
  vi.stubGlobal('Worker', FakeWorker)
  const client = new NestedTileClient()
  const request = { plan: { roots: [], definitions: [] }, view: { width: 10, height: 10, ox: 5, oy: 5, ppu: 3, dpr: 1 }, ink: '#d7bd82', opacity: .55, stroke: 1 }
  const first = client.render(request), firstCheck = expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const old = worker!.messages.at(-1)!.id
  const second = client.render(request), id = worker!.messages.at(-1)!.id
  await firstCheck
  worker!.onmessage?.({ data: { kind: 'error', id: old, message: 'stale' } })
  const stats = { paths: 0, culled: 0, tiles: 0, pixels: 100, ms: 1 }
  worker!.onmessage?.({ data: { kind: 'done', id, stats } })
  await expect(second).resolves.toMatchObject({ stats })
  const abort = new AbortController(), third = client.render(request, abort.signal)
  const thirdCheck = expect(third).rejects.toMatchObject({ name: 'AbortError' })
  abort.abort(); await thirdCheck
  client.dispose(); expect(worker!.terminated).toBe(true)
})
