import type { Game } from '../core/economy/game'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../core/performance'
import { analysisSnapshot } from './sigil/analysisSnapshot'
export interface PreviewAdapter<Wire, Display, Inventory> { role: string; key(g: Game): string; unpack(wire: Wire): Display; inventory(g: Game): Inventory; options?(g: Game): Record<string, unknown>; seed?(g: Game): { fields: Record<string, unknown>; transfers: Transferable[] }; knownCaches?(g: Game): unknown; adopt?(g: Game, display: Display): void; settle?(display: Display, previous: Display): Display }
interface PreviewReply<Wire> { seq: number; key: string; preview?: Wire; error?: string; performanceMs?: number; partial?: boolean; cacheOnly?: boolean }

interface Desired { key: string; owner: Game['state']; revision: number | string }
/** Shared read-only display channel: one warm Worker, one job, latest request wins. */
export class SnapshotPreviewClient<Wire, Display, Inventory> {
  private listeners = new Set<() => void>()
  private revision = 0
  private desired?: Desired
  private result?: Desired & { display?: Display; error?: boolean; complete?: boolean }
  private worker?: Worker
  private sent?: Desired
  private job?: { seq: number; desired: Desired }
  private seq = 0
  private timer?: ReturnType<typeof setTimeout>
  private watchdog?: ReturnType<typeof setTimeout>
  constructor(private game: Game, private adapter: PreviewAdapter<Wire, Display, Inventory>) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener); if (!this.listeners.size) this.cancel() }
  }
  snapshot = () => this.revision
  private changed() { this.revision++; for (const listener of this.listeners) listener() }
  private valid(want: Desired) { return this.game.state === want.owner && this.adapter.key(this.game) === want.key }
  current(key: string) {
    return this.result?.key === key && this.valid(this.result) ? this.result : undefined
  }
  request(key?: string, revision: number | string = 0) {
    if (!key) { this.cancel(); return }
    if (this.desired?.key === key && this.desired.owner === this.game.state && this.desired.revision === revision) { this.schedule(); return }
    this.desired = { key, owner: this.game.state, revision }; this.schedule()
  }
  /** Retain the displayed result and warm worker, but refill authority caches
   * if an entry was evicted after the acknowledged snapshot was submitted. */
  refreshCaches(key: string) {
    if (this.job || this.timer) return
    const current = this.current(key)
    if (!current?.display) return
    this.sent = undefined
    this.request(key, current.revision === 0 ? 1 : 0)
  }
  retry() { this.result = undefined; this.cancel(false); this.changed(); this.schedule() }
  private cancel(clear = true) {
    this.seq++; clearTimeout(this.timer); clearTimeout(this.watchdog)
    this.timer = this.watchdog = undefined; this.job = undefined
    this.worker?.terminate(); this.worker = undefined; this.sent = undefined
    if (clear) this.desired = undefined
  }
  private schedule() {
    const current = this.desired && this.current(this.desired.key)
    if (this.timer || this.job || !this.listeners.size || !this.desired
      || current?.error || current?.complete !== false && current?.revision === this.desired.revision) return
    this.timer = setTimeout(() => { this.timer = undefined; this.start() }, 40)
  }
  private start() {
    const desired = this.desired
    if (!desired || !this.valid(desired) || this.job || !this.listeners.size) return
    const seq = ++this.seq; this.job = { seq, desired }
    const fail = () => {
      if (this.job?.seq !== seq) return
      clearTimeout(this.watchdog); this.watchdog = undefined; this.job = undefined
      this.worker?.terminate(); this.worker = undefined; this.sent = undefined
      if (this.desired?.key === desired.key && this.valid(desired)) {
        this.result = { ...desired, display: this.current(desired.key)?.display, error: true, complete: false }; this.changed()
      }
      this.schedule()
    }
    // A Worker failure/missing Worker never falls back to a live synchronous solve.
    if (typeof Worker === 'undefined') { fail(); return }
    try {
      this.worker ??= new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module', name: this.adapter.role })
      const worker = this.worker
      worker.onmessage = ({ data }: MessageEvent<PreviewReply<Wire>>) => {
        if (this.worker !== worker || this.job?.seq !== seq || data.seq !== seq || data.key !== desired.key) return
        if (typeof data.performanceMs === 'number') {
          reportBackgroundPerformance('solve', data.performanceMs)
          clearTimeout(this.watchdog); this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT); return
        }
        if (data.error || !data.preview) { fail(); return }
        clearTimeout(this.watchdog); this.watchdog = undefined
        try { if (this.desired?.key === desired.key && this.valid(desired)) {
          let display = this.adapter.unpack(data.preview)
          if (!data.cacheOnly && this.result?.display && this.result.key === desired.key && this.valid(this.result))
            display = this.adapter.settle?.(display, this.result.display) ?? display
          this.adapter.adopt?.(this.game, display)
          if (!data.cacheOnly) { this.result = { ...desired, display, complete: !data.partial }; this.changed() }
        } } catch { fail(); return }
        if (this.job?.seq !== seq) return
        if (data.partial) this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        else { this.job = undefined; this.schedule() }
      }
      worker.onerror = fail
      this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
      const request: { seq: number; key: string; snapshot?: string; inventory?: Inventory; knownCaches?: unknown } = { ...this.adapter.options?.(this.game), seq, key: desired.key }
      let transfers: Transferable[] = []
      if (this.sent?.key !== desired.key || this.sent.owner !== desired.owner) {
        request.snapshot = analysisSnapshot(this.game)
        if (this.sent?.owner !== desired.owner) {
          const seed = this.adapter.seed?.(this.game)
          if (seed) { Object.assign(request, seed.fields); transfers = seed.transfers }
        }
        // Seed-capable adapters acknowledge the source caches above. Otherwise
        // a new worker/owner returns a complete handoff. Edits acknowledge only
        // caches the live owner still actually retains.
        if (this.sent?.owner === desired.owner) request.knownCaches = this.adapter.knownCaches?.(this.game)
      }
      else request.inventory = this.adapter.inventory(this.game)
      worker.postMessage(request, transfers); this.sent = desired
    } catch { fail() }
  }
}
