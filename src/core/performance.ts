/** Local timing signals only; no document contents or external telemetry. */
export type PerformanceSource = 'solve' | 'render' | 'frame'
export interface PerformanceSample { source: PerformanceSource; ms: number; at: number; execution?: 'background' }
/** Cold geometry can legitimately exceed thirty seconds; stage replies renew it. */
export const ANALYSIS_IDLE_TIMEOUT = 120_000
const listeners = new Set<(sample: PerformanceSample) => void>()
const recent: PerformanceSample[] = []
let measuring = false

export function reportPerformance(source: PerformanceSource, ms: number, at = performance.now(), execution?: 'background') {
  if (!Number.isFinite(ms) || ms < 250) return
  const sample: PerformanceSample = { source, ms, at, ...(execution ? { execution } : {}) }
  recent.push(sample)
  if (recent.length > 8) recent.shift()
  for (const listener of listeners) {
    try { listener(sample) } catch { /* Monitoring must never interrupt game work. */ }
  }
}
/** Worker latency is diagnostic information, never evidence of a missed frame. */
export const reportBackgroundPerformance = (source: PerformanceSource, ms: number) => reportPerformance(source, ms, performance.now(), 'background')

export type MainThreadStage = 'snapshot' | 'result' | 'geometry' | 'snap' | 'paint'
const mainThreadSamples: { stage: MainThreadStage; ms: number; at: number }[] = []
/** Local bounded diagnostics; no documents, save writes or warning side effects. */
export function measureMainThread<T>(stage: MainThreadStage, work: () => T): T {
  if (typeof document === 'undefined') return work()
  const start = performance.now()
  try { return work() }
  finally {
    const at = performance.now(), ms = at - start
    if (ms >= 8) {
      mainThreadSamples.push({ stage, ms, at })
      if (mainThreadSamples.length > 64) mainThreadSamples.shift()
    }
  }
}
export const mainThreadPerformance = () => mainThreadSamples.map(s => ({ ...s }))

/** Initial preparation is exempt. Later edits remain monitored even while a
 * new solve is pending, provided the player is interacting with the canvas. */
export class InteractionPerformanceWindow {
  private session = ''
  private readyAt: number | undefined
  private loaded = false
  private activeAt = -Infinity
  update(session: string, ready: boolean, at: number) {
    if (session !== this.session) { this.session = session; this.readyAt = undefined; this.loaded = false; this.activeAt = -Infinity }
    if (!this.loaded) {
      if (!ready) this.readyAt = undefined
      else { this.readyAt ??= at; if (at - this.readyAt >= 2000) this.loaded = true }
    }
  }
  activity(at: number) { this.activeAt = at }
  allows(at: number) { return this.loaded && at >= this.activeAt && at - this.activeAt <= 5000 }
}
export function observePerformance(listener: (sample: PerformanceSample) => void) {
  listeners.add(listener)
  // Diagnostic observers can inspect recent timings; UI gating excludes loading.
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

/** Three foreground stalls in ten seconds, or one severe foreground stall;
 * give a minute of quiet after acknowledgement. Worker latency is excluded. */
export class PerformanceBoundary {
  private stalls: number[] = []
  private pending = false
  private cooldownUntil = 0
  sample(s: PerformanceSample): boolean {
    if (s.source !== 'frame' || s.execution === 'background') return false
    if (this.pending || s.at < this.cooldownUntil || !Number.isFinite(s.ms)) return false
    const threshold = 250
    const severe = 1500
    if (s.ms < threshold) return false
    this.stalls = this.stalls.filter(at => s.at - at <= 10_000)
    if (!this.stalls.length || s.at - this.stalls[this.stalls.length - 1] >= 500) this.stalls.push(s.at)
    if (s.ms < severe && this.stalls.length < 3) return false
    this.pending = true
    return true
  }
  acknowledge(at: number) { this.pending = false; this.stalls = []; this.cooldownUntil = at + 60_000 }
  reset() { this.pending = false; this.stalls = []; this.cooldownUntil = 0 }
  discard() { this.pending = false; this.stalls = [] }
}
