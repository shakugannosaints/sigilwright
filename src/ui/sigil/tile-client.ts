import type { PaintPlan, PaintRequest, PaintTile, TileRequest, TileResponse, PaintStats } from './tile-plan'
import { reportBackgroundPerformance } from '../../core/performance'

export interface PaintedTile { tile: PaintTile; blob: Blob }
/** A client owns one Worker. New requests replace both active and queued work. */
export class NestedTileClient {
  private worker = new Worker(new URL('./nested.worker.ts', import.meta.url), { type: 'module' })
  private id = 0
  private sceneId = 0
  private uploadedPlan?: PaintPlan
  private stopped = false
  private reject?: (reason: Error) => void
  render(request: PaintRequest, signal?: AbortSignal, timeoutMs?: number): Promise<{ tiles: PaintedTile[]; stats: PaintStats }> {
    return this.start(request, signal, timeoutMs)
  }
  /** Consume transferred pixels synchronously; the client closes each bitmap,
   * including stale replies, cancellation and exceptions in the consumer. */
  paint(request: PaintRequest, consume: (tile: PaintTile, bitmap: ImageBitmap) => void, signal?: AbortSignal, timeoutMs?: number): Promise<PaintStats> {
    return this.start(request, signal, timeoutMs, consume).then(result => result.stats)
  }
  private start(request: PaintRequest, signal?: AbortSignal, timeoutMs?: number, consume?: (tile: PaintTile, bitmap: ImageBitmap) => void): Promise<{ tiles: PaintedTile[]; stats: PaintStats }> {
    if (this.stopped) return Promise.reject(new Error('Drawing worker unavailable'))
    this.cancel()
    const id = ++this.id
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
        if (settled || data.id !== id || id !== this.id) { if (data.kind === 'tile' && 'bitmap' in data) data.bitmap.close(); return }
        if (data.kind === 'tile') {
          if ('bitmap' in data) {
            try { if (!consume) throw new Error('Unexpected drawing bitmap'); consume(data.tile, data.bitmap) }
            catch (error) { cleanup(); reject(error) }
            finally { data.bitmap.close() }
          } else if (consume) { cleanup(); reject(new Error('Unexpected drawing PNG')) }
          else tiles.push({ tile: data.tile, blob: data.blob })
        }
        else if (data.kind === 'done') { reportBackgroundPerformance('render', data.stats.ms); cleanup(); resolve({ tiles, stats: data.stats }) }
        else { this.uploadedPlan = undefined; cleanup(); reject(new Error(data.message)) }
      }
      this.worker.onerror = e => {
        if (settled || id !== this.id) return
        this.uploadedPlan = undefined; cleanup(); reject(new Error(e.message))
      }
      if (timeoutMs) watchdog = setTimeout(() => {
        cleanup(); this.stopped = true; this.uploadedPlan = undefined; this.worker.terminate(); reject(new Error('Drawing timed out'))
      }, timeoutMs)
      const { plan, ...settings } = request
      const changed = plan !== this.uploadedPlan, sceneId = changed ? this.sceneId + 1 : this.sceneId
      try {
        this.worker.postMessage({ ...settings, kind: 'render', id, sceneId, ...(consume ? { transport: 'bitmap' as const } : {}), ...(changed ? { plan } : {}) } satisfies TileRequest)
        this.uploadedPlan = plan; this.sceneId = sceneId
      } catch (error) { this.uploadedPlan = undefined; cleanup(); reject(error) }
    })
  }
  cancel() { this.reject?.(new DOMException('Drawing superseded', 'AbortError')); if (!this.stopped) this.worker.postMessage({ kind: 'cancel', id: ++this.id }) }
  dispose() { this.cancel(); this.stopped = true; this.uploadedPlan = undefined; this.worker.terminate() }
}
