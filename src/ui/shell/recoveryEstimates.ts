import type { Game } from '../../core/economy/game'
import type { ResetLayer } from '../../core/economy/reset'
import { analysisSnapshot } from '../sigil/analysisSnapshot'

export interface RecoveryContext { stats: Game['stats']; flow: Game['flow']; key: string }
interface Estimate extends RecoveryContext { seconds: number; missing: string[] }
const sameContext = (a?: RecoveryContext, b?: RecoveryContext) => a?.stats === b?.stats && a?.flow === b?.flow
const sameRequest = (a?: RecoveryContext, b?: RecoveryContext) => sameContext(a, b) && a?.key === b?.key

/** One display forecast per Game/layer, shared by the panel and its confirmation. */
export class RecoveryEstimates {
  private listeners = new Set<() => void>()
  private revision = 0
  private desired?: RecoveryContext
  private completed?: Estimate
  private worker?: Worker
  private timer?: ReturnType<typeof setTimeout>
  private busy = false
  private seq = 0
  error = false
  constructor(private g: Game, private layer: ResetLayer) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
      if (!this.listeners.size) { this.cancel(); this.desired = undefined; this.error = false }
    }
  }
  snapshot = () => this.revision
  private changed() { this.revision++; for (const listener of this.listeners) listener() }
  estimate(want?: RecoveryContext) { return want && sameContext(want, this.completed) ? this.completed : undefined }
  pending(want?: RecoveryContext) { return !want || !sameRequest(want, this.completed) }

  private cancel() {
    this.seq++; clearTimeout(this.timer); this.timer = undefined
    this.worker?.terminate(); this.worker = undefined; this.busy = false
  }
  request(want?: RecoveryContext) {
    if (sameRequest(want, this.desired)) return
    // Geometry/economy changes invalidate a running simulation immediately. A
    // growing payout can finish its current bucket and then request the latest.
    if (!sameContext(want, this.desired)) this.cancel()
    this.desired = want; this.error = false; this.changed()
    this.schedule(80)
  }
  retry = () => { this.error = false; this.changed(); this.schedule(80) }
  private schedule(delay: number) {
    if (this.busy || this.error || !this.listeners.size || !this.desired || !this.pending(this.desired)) return
    clearTimeout(this.timer); this.timer = setTimeout(() => this.start(), delay)
  }
  private start() {
    const want = this.desired
    if (this.busy || this.error || !this.listeners.size || !want || !this.pending(want)) return
    this.busy = true
    const id = ++this.seq
    const fail = () => {
      if (this.seq !== id || !this.busy) return
      // A failed older payout bucket must not suppress the latest request.
      const current = sameRequest(want, this.desired)
      this.cancel(); this.error = current; this.changed()
      if (!current) this.schedule(80)
    }
    const complete = (seconds: number, missing: string[] = []) => {
      if (this.seq !== id || !this.busy) return
      clearTimeout(this.timer); this.timer = undefined; this.busy = false
      if (sameContext(this.desired, want)) this.completed = { ...want, seconds, missing }
      this.changed(); this.schedule(200)
    }
    if (typeof Worker !== 'undefined') {
      try {
        this.worker ??= new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'recovery' })
        this.worker.onmessage = ({ data }) => {
          if (data.id !== id || this.seq !== id) return
          if (data.error || typeof data.seconds !== 'number' || Number.isNaN(data.seconds) || data.seconds < 0) fail()
          else complete(data.seconds, Array.isArray(data.missing) ? data.missing.filter((value: unknown) => typeof value === 'string') : [])
        }
        this.worker.onerror = fail
        this.timer = setTimeout(fail, 30000)
        this.worker.postMessage({ id, layer: this.layer, snapshot: analysisSnapshot(this.g), scores: this.g.curveScoreSnapshot() })
      } catch { fail() }
    } else {
      this.timer = setTimeout(() => {
        try { complete(this.g.prestigePreview(this.layer).recoverySeconds, this.g.recoveryMissingIncome(this.layer)) } catch { fail() }
      }, 0)
    }
  }
}

const services = new WeakMap<Game, Map<ResetLayer, RecoveryEstimates>>()
export function recoveryEstimatesFor(g: Game, layer: ResetLayer) {
  let layers = services.get(g)
  if (!layers) { layers = new Map(); services.set(g, layers) }
  let service = layers.get(layer)
  if (!service) { service = new RecoveryEstimates(g, layer); layers.set(layer, service) }
  return service
}
