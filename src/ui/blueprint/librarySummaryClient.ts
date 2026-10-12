import type { Game } from '../../core/economy/game'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../../core/performance'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { computeSummary, rememberProductionSummary, summariesFor, type SummaryResult } from './librarySummaries'

/** One warm library queue per Game, shared by lists, goals and device cards. */
export class LibrarySummaryClient {
  private cache
  private listeners = new Set<() => void>()
  private revision = 0
  private users = 0
  private seq = 0
  private worker?: Worker
  private busy = false
  private owner
  private sent?: { owner: Game['state']; version: string }
  private timer?: ReturnType<typeof setTimeout>
  private refreshTimer?: ReturnType<typeof setTimeout>
  private idle?: ReturnType<typeof setTimeout>
  error = false
  constructor(private g: Game) { this.cache = summariesFor(g); this.owner = g.state }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  snapshot = () => this.revision
  private changed() { this.revision++; for (const fn of this.listeners) fn() }
  private publish() {
    this.refreshTimer ??= setTimeout(() => { this.refreshTimer = undefined; this.changed() }, 100)
  }
  watch() {
    clearTimeout(this.idle); this.users++
    this.request()
    let released = false
    return () => {
      if (released) return
      released = true
      if (--this.users === 0) this.idle = setTimeout(() => this.stop(), 100)
    }
  }
  request = () => {
    if (this.owner !== this.g.state) { this.stop(); this.owner = this.g.state; this.error = false }
    if (!this.users || this.busy || this.timer || this.error) return
    if (!this.cache.pending(this.g).length) return
    this.timer = setTimeout(() => { this.timer = undefined; this.start() }, 40)
  }
  retry = () => { this.error = false; this.changed(); this.request() }
  private stop() {
    this.seq++; clearTimeout(this.timer); clearTimeout(this.refreshTimer); clearTimeout(this.idle)
    this.timer = this.refreshTimer = this.idle = undefined
    this.worker?.terminate(); this.worker = undefined; this.sent = undefined; this.busy = false
  }
  private start() {
    if (!this.users || this.error) return
    for (const id of this.g.state.designOrder) if (!this.cache.current(this.g, id)) rememberProductionSummary(this.g, id)
    // Finish small batches so a later edit takes priority before the remaining
    // library, rather than waiting behind a whole cold 68-design scan.
    const requests = this.cache.pending(this.g).slice(0, 4)
    if (!requests.length) { this.publish(); return }
    const owner = this.g.state, seq = ++this.seq
    this.busy = true
    const valid = () => this.seq === seq && this.busy
    const finish = () => { clearTimeout(this.timer); this.timer = undefined; this.busy = false; this.publish(); this.request() }
    const fail = () => {
      if (!valid()) return
      this.worker?.terminate(); this.worker = undefined; this.sent = undefined; this.error = true; finish()
    }
    const accept = (results: SummaryResult[]) => {
      if (this.g.state !== owner || !this.users) return
      for (const row of results) this.cache.accept(this.g, row)
      this.publish()
    }
    if (typeof Worker !== 'undefined') {
      try {
        this.worker ??= new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'library' })
        const worker = this.worker
        worker.onmessage = ({ data }) => {
          if (!valid() || this.worker !== worker || data.seq !== seq) return
          clearTimeout(this.timer)
          if (typeof data.performanceMs === 'number') reportBackgroundPerformance('solve', data.performanceMs)
          else if (data.error) { fail(); return }
          else {
            accept(data.results)
            if (data.done) { finish(); return }
          }
          this.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        }
        worker.onerror = () => { if (this.worker === worker) fail() }
        this.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        const version = `${this.g.geometryContextKey()}|${this.g.economicContextKey()}|${this.g.designsKey()}`
        const snapshot = this.sent?.owner === owner && this.sent.version === version ? undefined : analysisSnapshot(this.g)
        worker.postMessage({ seq, snapshot, requests }); this.sent = { owner, version }
      } catch { fail() }
    } else {
      let index = 0
      const next = () => {
        if (!valid()) return
        if (this.g.state !== owner || !this.users) { finish(); return }
        try { accept([computeSummary(this.g, requests[index++], false)]) } catch { fail(); return }
        if (index < requests.length) this.timer = setTimeout(next, 0)
        else finish()
      }
      this.timer = setTimeout(next, 0)
    }
  }
}
const clients = new WeakMap<Game, LibrarySummaryClient>()
export function librarySummariesFor(g: Game) {
  let client = clients.get(g)
  if (!client) { client = new LibrarySummaryClient(g); clients.set(g, client) }
  return client
}
