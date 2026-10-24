import type { PaintPlan, PaintRequest, PaintTile, TileMessage, TileRequest, TileResponse, PaintStats } from './tile-plan'
import { reportBackgroundPerformance } from '../../core/performance'
import { completedFrames, frameKey } from './tile-cache'

export interface PaintedTile { tile: PaintTile; blob: Blob }
/** A client owns one Worker. New requests replace both active and queued work. */
export class NestedTileClient {
  private worker = new Worker(new URL('./nested.worker.ts', import.meta.url), { type: 'module' })
  private id = 0
  private sceneId = 0
  private surfaceId = 0
  private uploadedPlan?: PaintPlan
  private stopped = false
  private failure?: Error
  private reject?: (reason: Error) => void
  constructor() {
    // Loading can fail during the debounce before the first drawing request.
    // Record that failure before transferring a display surface to the Worker.
    this.worker.onerror = event => {
      event.preventDefault()
      this.failure = new Error(event.message || 'Drawing worker unavailable')
      this.stopped = true; this.uploadedPlan = undefined; this.worker.terminate()
      this.reject?.(this.failure)
    }
  }
  render(request: PaintRequest, signal?: AbortSignal, timeoutMs?: number): Promise<{ tiles: PaintedTile[]; stats: PaintStats }> {
    return this.start(request, signal, timeoutMs)
  }
  /** Consume transferred pixels synchronously; the client closes each bitmap,
   * including stale replies, cancellation and exceptions in the consumer. */
  paint(request: PaintRequest, consume: (tile: PaintTile, bitmap: ImageBitmap) => void, signal?: AbortSignal, timeoutMs?: number): Promise<PaintStats> {
    return this.start(request, signal, timeoutMs, consume).then(result => result.stats)
  }
  attachSurface(canvas: HTMLCanvasElement): number | undefined {
    if (this.stopped) throw this.failure ?? new Error('Drawing worker unavailable')
    if (typeof canvas.transferControlToOffscreen !== 'function') return
    const surface = canvas.transferControlToOffscreen(), id = ++this.surfaceId
    this.worker.postMessage({ kind: 'surface', id, canvas: surface } satisfies TileMessage, [surface])
    return id
  }
  releaseSurface(id: number) { if (!this.stopped) this.worker.postMessage({ kind: 'release', id } satisfies TileMessage) }
  present(request: PaintRequest, surface: number, previousSurface: number | undefined, consume: () => void, signal?: AbortSignal, timeoutMs?: number): Promise<PaintStats> {
    return this.start(request, signal, timeoutMs, undefined, { id: surface, previous: previousSurface, consume }).then(result => result.stats)
  }
  private start(request: PaintRequest, signal?: AbortSignal, timeoutMs?: number, consume?: (tile: PaintTile, bitmap: ImageBitmap) => void,
    surface?: { id: number; previous?: number; consume: () => void }): Promise<{ tiles: PaintedTile[]; stats: PaintStats }> {
    if (this.stopped) return Promise.reject(this.failure ?? new Error('Drawing worker unavailable'))
    this.cancel()
    const id = ++this.id
    const cacheKey = surface ? frameKey(request) : undefined
    return new Promise((resolve, reject) => {
      const tiles: PaintedTile[] = []
      let watchdog: ReturnType<typeof setTimeout> | undefined
      let settled = false
      const cleanup = () => { settled = true; if (watchdog !== undefined) clearTimeout(watchdog); signal?.removeEventListener('abort', abort); this.reject = undefined }
      const abort = () => { this.worker.postMessage({ kind: 'cancel', id: ++this.id }); cleanup(); reject(new DOMException('Drawing cancelled', 'AbortError')) }
      this.reject = error => { cleanup(); reject(error) }
      if (signal?.aborted) { abort(); return }
      signal?.addEventListener('abort', abort, { once: true })
      this.worker.onmessage = ({ data }: MessageEvent<TileResponse>) => {
        if (data.kind === 'disposed') return
        if (data.kind === 'cache') {
          if (!settled && data.id === id && id === this.id && cacheKey === data.key) completedFrames.set(data.key, { bitmap: data.bitmap, stats: data.stats })
          else data.bitmap.close()
          return
        }
        if (settled || data.id !== id || id !== this.id) { if (data.kind === 'tile' && 'bitmap' in data) data.bitmap.close(); return }
        if (data.kind === 'tile') {
          if ('bitmap' in data) {
            try { if (!consume) throw new Error('Unexpected drawing bitmap'); consume(data.tile, data.bitmap) }
            catch (error) { cleanup(); reject(error) }
            finally { data.bitmap.close() }
          } else if (consume) { cleanup(); reject(new Error('Unexpected drawing PNG')) }
          else tiles.push({ tile: data.tile, blob: data.blob })
        }
        else if (data.kind === 'presented') {
          try { if (!surface) throw new Error('Unexpected drawing surface'); surface.consume() }
          catch (error) { cleanup(); reject(error) }
        }
        else if (data.kind === 'done') { reportBackgroundPerformance('render', data.stats.ms); cleanup(); resolve({ tiles, stats: data.stats }) }
        else { this.uploadedPlan = undefined; cleanup(); reject(new Error(data.message)) }
      }
      this.worker.onerror = event => {
        // Each request owns recovery; idle and superseded handlers also consume
        // native errors before they reach the page-level fatal-error guard.
        event.preventDefault()
        if (settled || id !== this.id) return
        this.uploadedPlan = undefined; cleanup(); reject(new Error(event.message))
      }
      if (timeoutMs) watchdog = setTimeout(() => {
        cleanup(); this.stopped = true; this.uploadedPlan = undefined; this.worker.terminate(); reject(new Error('Drawing timed out'))
      }, timeoutMs)
      const { plan, ...settings } = request
      const changed = plan !== this.uploadedPlan, sceneId = changed ? this.sceneId + 1 : this.sceneId
      const post = (cached?: { bitmap: ImageBitmap; stats: PaintStats }) => {
        if (settled || this.stopped || id !== this.id) { cached?.bitmap.close(); return }
        try {
          this.worker.postMessage({ ...settings, kind: 'render', id, sceneId, cacheKey, cached,
            ...(surface ? { transport: 'surface' as const, surface: surface.id, previousSurface: surface.previous } : consume ? { transport: 'bitmap' as const } : {}), ...(changed ? { plan } : {}) } satisfies TileRequest, cached ? [cached.bitmap] : [])
          this.uploadedPlan = plan; this.sceneId = sceneId
        } catch (error) { cached?.bitmap.close(); this.uploadedPlan = undefined; cleanup(); reject(error) }
      }
      const cached = cacheKey && completedFrames.get(cacheKey)
      if (cached && typeof createImageBitmap === 'function') {
        void createImageBitmap(cached.bitmap).then(bitmap => post({ bitmap, stats: cached.stats }), () => post())
      } else post()
    })
  }
  cancel() { this.reject?.(new DOMException('Drawing superseded', 'AbortError')); if (!this.stopped) this.worker.postMessage({ kind: 'cancel', id: ++this.id }) }
  dispose() {
    this.cancel(); this.stopped = true; this.uploadedPlan = undefined
    if (!this.surfaceId) { this.worker.terminate(); return }
    // Transferred placeholder canvases cannot be resized on the main thread.
    // Let the Worker release their backing stores before terminating it.
    const stop = () => { clearTimeout(timer); this.worker.terminate() }
    const timer = setTimeout(stop, 1000)
    this.worker.onmessage = ({ data }: MessageEvent<TileResponse>) => {
      if ('bitmap' in data) data.bitmap.close()
      if (data.kind === 'disposed') stop()
    }
    this.worker.onerror = event => { event.preventDefault(); stop() }
    try { this.worker.postMessage({ kind: 'dispose', id: ++this.id } satisfies TileMessage) } catch { stop() }
  }
}
