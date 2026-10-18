import { SIGIL_APPEARANCE as A } from './appearance'
import type { PaintRequest, PaintStats } from './tile-plan'

export interface CachedFrame { bitmap: ImageBitmap; stats: PaintStats }
/** Completed native frames only. No Game, document graph or stale callback is
 * retained, and every evicted bitmap is explicitly closed. */
export class FrameBitmapPool {
  private entries = new Map<string, CachedFrame>()
  private bytes = 0
  constructor(private budget = 24 * 1024 * 1024, private limit = 6) {}
  private weight(key: string, frame: CachedFrame) { return frame.bitmap.width * frame.bitmap.height * 4 + key.length * 2 }
  get(key: string) {
    const hit = this.entries.get(key)
    if (hit) { this.entries.delete(key); this.entries.set(key, hit) }
    return hit
  }
  set(key: string, frame: CachedFrame) {
    const old = this.entries.get(key)
    if (old) { this.bytes -= this.weight(key, old); this.entries.delete(key); if (old.bitmap !== frame.bitmap) old.bitmap.close() }
    const weight = this.weight(key, frame)
    if (weight > this.budget) { frame.bitmap.close(); return }
    this.entries.set(key, frame); this.bytes += weight
    while (this.bytes > this.budget || this.entries.size > this.limit) {
      const first = this.entries.keys().next().value!, entry = this.entries.get(first)!
      this.bytes -= this.weight(first, entry); this.entries.delete(first); entry.bitmap.close()
    }
  }
  clear() { for (const entry of this.entries.values()) entry.bitmap.close(); this.entries.clear(); this.bytes = 0 }
  get size() { return this.entries.size }
  get retainedBytes() { return this.bytes }
}
export const completedFrames = new FrameBitmapPool()
export function frameKey(request: PaintRequest): string | undefined {
  if (!request.plan.cacheKey) return
  return JSON.stringify([A.version, request.plan.cacheKey, request.view, request.ink, request.opacity, request.stroke, request.backend ?? 'auto'])
}
