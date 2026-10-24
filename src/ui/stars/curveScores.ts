import type { Game, CurveScoreResult } from '../../core/economy/game'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { ANALYSIS_IDLE_TIMEOUT } from '../../core/performance'

/** One job per Game, shared by views and confirmations. Only scalar facts enter the main Game. */
export class CurveScores {
  private listeners = new Set<() => void>()
  private worker?: Worker
  private timer?: ReturnType<typeof setTimeout>
  private busy = false
  private revision = 0
  private generation = 0
  private off?: () => void
  private productionFirst = false
  error = false
  constructor(private g: Game) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.revision
  private changed() { this.revision++; for (const listener of this.listeners) listener() }
  pending() { return this.g.state.ward >= 4 && this.g.pendingCurveScores().length > 0 }
  start = () => {
    if (this.busy || this.error || this.g.state.ward < 4) return
    const requests = this.g.pendingCurveScores()
    if (!requests.length) return
    // Cold production and curve certification otherwise solve the same large
    // deployed drawings concurrently. Let the shell hand off production first;
    // its later curve results can also make this independent job unnecessary.
    if (this.productionFirst && typeof Worker !== 'undefined' && this.g.state.blueprint.nodes.some(n =>
      n.type === 'sigil' && !!n.design && this.g.designReady(n.design) && !this.g.peekProductionShape(n.design))) {
      clearTimeout(this.timer); this.timer = setTimeout(this.start, 250); return
    }
    const generation = ++this.generation
    this.busy = true
    const finish = () => {
      if (generation !== this.generation || !this.busy) return
      clearTimeout(this.timer); this.worker?.terminate(); this.worker = undefined; this.busy = false
      this.changed()
      // Edits made while running invalidate individual replies and become the next bounded job.
      if (!this.error) this.timer = setTimeout(this.start, 0)
    }
    const fail = () => { if (generation === this.generation && this.busy) { this.error = true; finish() } }
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'curve' })
        this.worker.onmessage = ({ data }: MessageEvent<{ result?: CurveScoreResult; done?: boolean; error?: string }>) => {
          if (generation !== this.generation || !this.busy) return
          clearTimeout(this.timer)
          if (data.error) { fail(); return }
          if (data.result) { this.g.rememberCurveScore(data.result); this.changed() }
          if (data.done) finish()
          else this.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        }
        this.worker.onerror = event => { event.preventDefault(); fail() }
        this.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        this.worker.postMessage({ snapshot: analysisSnapshot(this.g), requests })
      } catch { fail() }
    } else {
      let i = 0
      const next = () => {
        if (generation !== this.generation) return
        try {
          const request = requests[i++], d = this.g.state.designs[request.id]
          if (d && this.g.curveScoreKey(request.id) === request.key) {
            const q = this.g.curveQuality(d.doc)
            this.g.rememberCurveScore({ ...request, q: q.eligible ? q.contribution : 0 })
          }
          this.changed()
          if (i < requests.length) this.timer = setTimeout(next, 0)
          else finish()
        } catch { fail() }
      }
      this.timer = setTimeout(next, 0)
    }
  }
  retry = () => { this.error = false; this.changed(); this.start() }
  watch(productionFirst = false) {
    this.productionFirst = productionFirst
    this.off ??= this.g.bus.on('change', () => {
      // Notifications can fire during an API mutation; take the snapshot after it finishes.
      if (!this.busy) { clearTimeout(this.timer); this.timer = setTimeout(this.start, 0) }
      this.changed()
    })
    this.timer = setTimeout(this.start, 0)
  }
  dispose() { this.generation++; clearTimeout(this.timer); this.worker?.terminate(); this.worker = undefined; this.busy = false; this.error = false; this.off?.(); this.off = undefined }
}
const caches = new WeakMap<Game, CurveScores>()
export function curveScoresFor(g: Game): CurveScores {
  let cache = caches.get(g)
  if (!cache) { cache = new CurveScores(g); caches.set(g, cache) }
  return cache
}
