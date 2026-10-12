import type { Game } from '../../core/economy/game'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../../core/performance'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { blueprintPreviewKey, unpackBlueprintPreview, type BlueprintDisplay } from './blueprintPreview'
import type { BlueprintPreviewReply, BlueprintPreviewRequest } from './blueprintPreviewEngine'

interface Desired { key: string; owner: Game['state']; revision: number }
/** Shared read-only display channel: one warm Worker, one job, latest request wins. */
export class BlueprintPreviewClient {
  private listeners = new Set<() => void>()
  private revision = 0
  private desired?: Desired
  private result?: Desired & { display?: BlueprintDisplay; error?: boolean }
  private worker?: Worker
  private sent?: Desired
  private job?: { seq: number; desired: Desired }
  private seq = 0
  private timer?: ReturnType<typeof setTimeout>
  private watchdog?: ReturnType<typeof setTimeout>
  constructor(private game: Game) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener); if (!this.listeners.size) this.cancel() }
  }
  snapshot = () => this.revision
  private changed() { this.revision++; for (const listener of this.listeners) listener() }
  private valid(want: Desired) { return this.game.state === want.owner && blueprintPreviewKey(this.game) === want.key }
  current(key: string) {
    return this.result?.key === key && this.valid(this.result) ? this.result : undefined
  }
  request(key?: string, revision = 0) {
    if (!key) { this.cancel(); return }
    if (this.desired?.key === key && this.desired.owner === this.game.state && this.desired.revision === revision) { this.schedule(); return }
    this.desired = { key, owner: this.game.state, revision }; this.schedule()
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
      || current?.error || current?.revision === this.desired.revision) return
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
        this.result = { ...desired, error: true }; this.changed()
      }
      this.schedule()
    }
    // A Worker failure/missing Worker never falls back to a live synchronous solve.
    if (typeof Worker === 'undefined') { fail(); return }
    try {
      this.worker ??= new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'blueprint' })
      const worker = this.worker
      worker.onmessage = ({ data }: MessageEvent<BlueprintPreviewReply>) => {
        if (this.worker !== worker || this.job?.seq !== seq || data.seq !== seq || data.key !== desired.key) return
        if (typeof data.performanceMs === 'number') {
          reportBackgroundPerformance('solve', data.performanceMs)
          clearTimeout(this.watchdog); this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT); return
        }
        if (data.error || !data.preview) { fail(); return }
        clearTimeout(this.watchdog); this.watchdog = undefined; this.job = undefined
        if (this.desired?.key === desired.key && this.valid(desired)) {
          this.result = { ...desired, display: unpackBlueprintPreview(data.preview) }; this.changed()
        }
        this.schedule()
      }
      worker.onerror = fail
      this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
      const request: BlueprintPreviewRequest = { seq, key: desired.key }
      if (this.sent?.key !== desired.key || this.sent.owner !== desired.owner) request.snapshot = analysisSnapshot(this.game)
      else request.inventory = { resources: Object.fromEntries(Object.entries(this.game.state.res).map(([id, n]) => [id, n.toString()])),
        queued: Object.fromEntries(this.game.state.blueprint.nodes.filter(n => n.cfg?.queued !== undefined).map(n => [n.id, n.cfg!.queued])) }
      worker.postMessage(request); this.sent = desired
    } catch { fail() }
  }
}
const clients = new WeakMap<Game, BlueprintPreviewClient>()
export function blueprintPreviewsFor(g: Game) {
  let client = clients.get(g)
  if (!client) { client = new BlueprintPreviewClient(g); clients.set(g, client) }
  return client
}
