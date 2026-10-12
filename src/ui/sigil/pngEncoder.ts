const MAX_BYTES = 32 * 1024 * 1024
const abortError = () => new DOMException('Preview cancelled', 'AbortError')
const check = (signal?: AbortSignal) => { if (signal?.aborted) throw abortError() }

/** One warm encoder for the serial SVG raster queue. Transfer a fresh bitmap
 * when supported, keeping the source canvas intact for a failed-worker fallback. */
export class PngEncoder {
  private worker?: Worker
  private idle?: ReturnType<typeof setTimeout>
  private seq = 0
  private busy = false
  private unavailable = false
  async encode(canvas: HTMLCanvasElement, signal?: AbortSignal): Promise<Blob> {
    check(signal)
    if (!this.unavailable && !this.busy && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' &&
      canvas.width * canvas.height * 4 <= MAX_BYTES) {
      try {
        const blob = await this.background(canvas, signal)
        check(signal); return blob
      } catch (error) {
        check(signal)
        if (error instanceof DOMException && error.name === 'AbortError') throw error
        // Unsupported OffscreenCanvas encoding, load errors and timeouts all
        // keep the established browser path. Do not retry every thumbnail.
        this.unavailable = true
      }
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value =>
      value ? resolve(value) : reject(new Error('preview encode')), 'image/png'))
    check(signal); return blob
  }
  private stop() {
    clearTimeout(this.idle); this.idle = undefined
    this.worker?.terminate(); this.worker = undefined
  }
  private background(canvas: HTMLCanvasElement, signal?: AbortSignal): Promise<Blob> {
    clearTimeout(this.idle); this.idle = undefined
    return new Promise((resolve, reject) => {
      const seq = ++this.seq
      let timer: ReturnType<typeof setTimeout> | undefined
      let settled = false
      const finish = (error?: Error, blob?: Blob) => {
        if (settled) return
        settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort)
        if (this.worker) this.worker.onmessage = this.worker.onerror = null
        this.busy = false
        if (error) { this.stop(); reject(error) }
        else { this.idle = setTimeout(() => this.stop(), 30000); resolve(blob!) }
      }
      const abort = () => finish(abortError())
      try {
        this.worker ??= new Worker(new URL('./png.worker.ts', import.meta.url), { type: 'module', name: 'png' })
        const worker = this.worker
        this.busy = true
        worker.onmessage = ({ data }) => {
          if (this.worker !== worker || data.seq !== seq) return
          if (data.blob instanceof Blob && data.blob.type === 'image/png') finish(undefined, data.blob)
          else finish(new Error(data.error ?? 'preview encode worker'))
        }
        worker.onerror = event => { event?.preventDefault(); finish(new Error('preview encode worker')) }
        signal?.addEventListener('abort', abort, { once: true })
        check(signal)
        timer = setTimeout(() => finish(new Error('preview encode timeout')), 10000)
        const width = canvas.width, height = canvas.height
        const post = (bitmap?: ImageBitmap) => {
          // A copy may finish after cancellation/timeout and a new job may now
          // own the encoder. Release that copy without disturbing the new job.
          if (settled) { bitmap?.close(); return }
          try {
            check(signal)
            if (bitmap) worker.postMessage({ seq, width, height, bitmap }, [bitmap])
            else {
              const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
              worker.postMessage({ seq, width, height, pixels: pixels.buffer }, [pixels.buffer])
            }
          } catch (error) { bitmap?.close(); finish(error instanceof Error ? error : new Error(String(error))) }
        }
        if (typeof createImageBitmap === 'function') {
          try { void createImageBitmap(canvas).then(post, () => post()) }
          catch { post() }
        } else post()
      } catch (error) { finish(error instanceof Error ? error : new Error(String(error))) }
    })
  }
}
const encoder = new PngEncoder()
export const encodePng = (canvas: HTMLCanvasElement, signal?: AbortSignal) => encoder.encode(canvas, signal)
