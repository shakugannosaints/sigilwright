import type { PaintTile, TileRequest, TileResponse, PaintStats } from './tile-plan'
import { reportPerformance } from '../../core/performance'

export interface PaintedTile { tile: PaintTile; blob: Blob }
/** A client owns one Worker. New requests replace both active and queued work. */
export class NestedTileClient {
  private worker = new Worker(new URL('./nested.worker.ts', import.meta.url), { type: 'module' })
  private id = 0
  private reject?: (reason: Error) => void
  render(request: Omit<TileRequest, 'id' | 'kind'>, signal?: AbortSignal, timeoutMs?: number): Promise<{ tiles: PaintedTile[]; stats: PaintStats }> {
    this.cancel()
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const tiles: PaintedTile[] = []
      let watchdog: ReturnType<typeof setTimeout> | undefined
      const cleanup = () => { if (watchdog !== undefined) clearTimeout(watchdog); signal?.removeEventListener('abort', abort); this.reject = undefined }
      const abort = () => { this.worker.postMessage({ kind: 'cancel', id: ++this.id }); cleanup(); reject(new DOMException('Drawing cancelled', 'AbortError')) }
      this.reject = error => { cleanup(); reject(error) }
      if (signal?.aborted) { abort(); return }
      signal?.addEventListener('abort', abort, { once: true })
      this.worker.onmessage = ({ data }: MessageEvent<TileResponse>) => {
        if (data.id !== id || id !== this.id) return
        if (data.kind === 'tile') tiles.push({ tile: data.tile, blob: data.blob })
        else if (data.kind === 'done') { reportPerformance('render', data.stats.ms); cleanup(); resolve({ tiles, stats: data.stats }) }
        else { cleanup(); reject(new Error(data.message)) }
      }
      this.worker.onerror = e => { cleanup(); reject(new Error(e.message)) }
      if (timeoutMs) watchdog = setTimeout(() => { cleanup(); this.worker.terminate(); reject(new Error('Drawing timed out')) }, timeoutMs)
      this.worker.postMessage({ ...request, kind: 'render', id } satisfies TileRequest)
    })
  }
  cancel() { this.reject?.(new DOMException('Drawing superseded', 'AbortError')); this.worker.postMessage({ kind: 'cancel', id: ++this.id }) }
  dispose() { this.cancel(); this.worker.terminate() }
}
