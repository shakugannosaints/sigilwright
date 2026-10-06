/** Local timing signals only; no document contents or external telemetry. */
export type PerformanceSource = 'solve' | 'render' | 'frame'
export interface PerformanceSample { source: PerformanceSource; ms: number; at: number }
/** Cold geometry can legitimately exceed thirty seconds; stage replies renew it. */
export const ANALYSIS_IDLE_TIMEOUT = 120_000
const listeners = new Set<(sample: PerformanceSample) => void>()
const recent: PerformanceSample[] = []
let measuring = false

export function reportPerformance(source: PerformanceSource, ms: number, at = performance.now()) {
  if (!Number.isFinite(ms) || ms < 250) return
  const sample = { source, ms, at }
  recent.push(sample)
  if (recent.length > 8) recent.shift()
  for (const listener of listeners) {
    try { listener(sample) } catch { /* Monitoring must never interrupt game work. */ }
  }
}
export function observePerformance(listener: (sample: PerformanceSample) => void) {
  listeners.add(listener)
  // Include a slow solve while the initial UI was still mounting.
  for (const sample of recent) if (performance.now() - sample.at < 10_000) {
    try { listener(sample) } catch { /* An optional observer cannot block mounting. */ }
  }
  return () => { listeners.delete(listener) }
}
export function measurePerformance<T>(source: PerformanceSource, work: () => T): T {
  if (measuring) return work() // Recursive sub-arrays are part of the outer solve.
  measuring = true
  const start = performance.now()
  try { return work() }
  finally { measuring = false; reportPerformance(source, performance.now() - start) }
}

/** Three distinct stalls in ten seconds, or one severe stall; deduplicate a
 * solve and its missed frame, then give a minute of quiet after acknowledgement. */
export class PerformanceBoundary {
  private stalls: number[] = []
  private pending = false
  private cooldownUntil = 0
  sample(s: PerformanceSample): boolean {
    if (this.pending || s.at < this.cooldownUntil || !Number.isFinite(s.ms)) return false
    const threshold = s.source === 'render' ? 500 : 250
    const severe = s.source === 'render' ? 2000 : 1500
    if (s.ms < threshold) return false
    this.stalls = this.stalls.filter(at => s.at - at <= 10_000)
    if (!this.stalls.length || s.at - this.stalls[this.stalls.length - 1] >= 500) this.stalls.push(s.at)
    if (s.ms < severe && this.stalls.length < 3) return false
    this.pending = true
    return true
  }
  acknowledge(at: number) { this.pending = false; this.stalls = []; this.cooldownUntil = at + 60_000 }
  reset() { this.pending = false; this.stalls = []; this.cooldownUntil = 0 }
}
