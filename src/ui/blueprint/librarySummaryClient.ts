import type { Game } from '../../core/economy/game'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../../core/performance'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { computeSummary, rememberProductionSummary, summariesFor, type SummaryResult } from './librarySummaries'

/** One warm library queue per Game, shared by lists, goals and device cards. */
export class LibrarySummaryClient {
  private cache
  private listeners = new Set<() => void>()
  private revision = 0
  private users = new Map<object, readonly string[] | undefined>()
  private active = new Set<string>()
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
  /** Undefined requests the catalog; scoped consumers take priority over it. */
  watch(ids?: readonly string[]) {
    const lease = {}
    clearTimeout(this.idle); this.users.set(lease, ids)
    this.request()
    let released = false
    return () => {
      if (released) return
      released = true
      this.users.delete(lease)
      if (!this.users.size) this.idle = setTimeout(() => this.stop(), 100)
      else this.request()
    }
  }
  private wanted() {
    const ids = new Set<string>()
    for (const scope of this.users.values()) if (scope) for (const id of scope) ids.add(id)
    if ([...this.users.values()].some(scope => scope === undefined)) for (const id of this.g.state.designOrder) ids.add(id)
    return [...ids]
  }
  request = () => {
    if (this.owner !== this.g.state) { this.stop(); this.owner = this.g.state; this.error = false }
    const ids = this.wanted()
    // Scrolling or closing a selector must not leave an unrelated expensive
    // drawing occupying the only queue. Keep the Worker warm otherwise.
    const urgent = new Set<string>()
    for (const scope of this.users.values()) if (scope) for (const id of scope) urgent.add(id)
    const missingUrgent = this.cache.pending(this.g, [...urgent])
    if (this.busy && (!ids.some(id => this.active.has(id)) ||
      missingUrgent.length > 0 && !missingUrgent.some(row => this.active.has(row.id)))) this.stop()
    if (!this.users.size || this.busy || this.timer || this.error) return
    if (!this.cache.pending(this.g, ids).length) return
    this.timer = setTimeout(() => { this.timer = undefined; this.start() }, 40)
  }
  retry = () => { this.error = false; this.changed(); this.request() }
  pausePreviews = () => { this.stop() }
  private stop() {
    this.seq++; clearTimeout(this.timer); clearTimeout(this.refreshTimer); clearTimeout(this.idle)
    this.timer = this.refreshTimer = this.idle = undefined
    this.worker?.terminate(); this.worker = undefined; this.sent = undefined; this.busy = false; this.active.clear()
  }
  private start() {
    if (!this.users.size || this.error) return
    const ids = this.wanted()
    for (const id of ids) if (!this.cache.current(this.g, id)) rememberProductionSummary(this.g, id)
    // Finish small batches so a later edit takes priority before the remaining
    // library, rather than waiting behind a whole cold 68-design scan.
    const requests = this.cache.pending(this.g, ids).slice(0, 4)
    if (!requests.length) { this.publish(); return }
    const owner = this.g.state, seq = ++this.seq
    this.busy = true
    this.active = new Set(requests.map(row => row.id))
    const valid = () => this.seq === seq && this.busy
    const finish = () => { clearTimeout(this.timer); this.timer = undefined; this.busy = false; this.active.clear(); this.publish(); this.request() }
    const fail = () => {
      if (!valid()) return
      this.worker?.terminate(); this.worker = undefined; this.sent = undefined; this.error = true; finish()
    }
    const accept = (results: SummaryResult[]) => {
      if (this.g.state !== owner || !this.users.size) return
      for (const row of results) { this.active.delete(row.id); this.cache.accept(this.g, row) }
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
        worker.onerror = event => { event.preventDefault(); if (this.worker === worker) fail() }
        this.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        const version = `${this.g.geometryContextKey()}|${this.g.economicContextKey()}|${this.g.designsKey()}`
        const snapshot = this.sent?.owner === owner && this.sent.version === version ? undefined : analysisSnapshot(this.g)
        worker.postMessage({ seq, snapshot, requests }); this.sent = { owner, version }
      } catch { fail() }
    } else {
      let index = 0
      const next = () => {
        if (!valid()) return
        if (this.g.state !== owner || !this.users.size) { finish(); return }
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
