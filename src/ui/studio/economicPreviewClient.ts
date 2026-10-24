import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../../core/performance'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { economicDetail, economicVersion, type EconomicDetail } from '../sigil/economicPreview'
import type { EconomicPreviewReply, EconomicPreviewRequest } from './economicPreviewEngine'
import { geometryDoc, sameDoc } from '../../core/sigil/ops'
import { packPreview, pointTransfers } from './preview'

export interface EconomicPreviewDesired { key: string; context: string; doc: SigilDoc; id?: string; compare?: boolean }
interface Result extends EconomicDetail { key: string; baseline?: EconomicDetail; error?: boolean }

/** One in-flight job and the latest draft, on a warm Worker for this Game/context. */
export class EconomicPreviewClient {
  private listeners = new Set<() => void>()
  private revision = 0
  private desired?: EconomicPreviewDesired
  private result?: Result
  private worker?: Worker
  private sentContext?: string
  private job?: { seq: number; desired: EconomicPreviewDesired }
  private seq = 0
  private quiet = 0
  private semantics?: string
  private timer?: ReturnType<typeof setTimeout>
  private watchdog?: ReturnType<typeof setTimeout>
  constructor(private game: Game) {}

  private currentContext(desired: EconomicPreviewDesired): boolean {
    return desired.context === economicVersion(this.game, desired.doc, desired.compare ? desired.id : undefined)
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
      if (!this.listeners.size) { this.cancel(); this.desired = undefined }
    }
  }
  snapshot = () => this.revision
  private changed() { this.revision++; for (const listener of this.listeners) listener() }
  current(key: string) { return this.result?.key === key ? this.result : undefined }

  request(desired?: EconomicPreviewDesired) {
    if (desired?.key === this.desired?.key) return
    const semantics = desired ? this.game.geometryContextKey() : undefined
    // Refresh changed references on the same Worker after its current job.
    // Income changes queue one fresh snapshot after the current job. Killing
    // that job on every familiar purchase starves expensive drawings forever.
    // Changed geometry semantics or a disabled preview still start clean.
    if (!desired || semantics !== this.semantics) this.cancel()
    else if (this.job && !sameDoc(geometryDoc(this.job.desired.doc), geometryDoc(desired.doc))) {
      // Input changed; allow a cooperative local solve to stop without throwing
      // away its warm engine. Income-only snapshots still finish in order.
      this.worker?.postMessage({ cancel: this.job.seq })
      clearTimeout(this.watchdog); this.watchdog = undefined
      this.seq++; this.job = undefined; this.sentContext = undefined
    }
    this.semantics = semantics
    this.desired = desired; this.quiet = Date.now(); this.changed(); this.schedule()
  }
  private cancel() {
    this.seq++; clearTimeout(this.timer); clearTimeout(this.watchdog)
    this.timer = this.watchdog = undefined; this.job = undefined
    this.worker?.terminate(); this.worker = undefined; this.sentContext = undefined
  }
  private schedule() {
    clearTimeout(this.timer); this.timer = undefined
    if (this.job || !this.listeners.size || !this.desired || this.current(this.desired.key)) return
    this.timer = setTimeout(() => this.start(), Math.max(0, this.quiet + 80 - Date.now()))
  }
  private start() {
    const desired = this.desired
    if (this.job || !this.listeners.size || !desired || this.current(desired.key)
      || !this.currentContext(desired)) return
    const seq = ++this.seq
    this.job = { seq, desired }
    const finish = (value: Omit<Result, 'key'>) => {
      if (this.job?.seq !== seq) return
      clearTimeout(this.watchdog); this.watchdog = undefined; this.job = undefined
      if (this.desired?.key === desired.key && this.currentContext(desired)) {
        this.result = { ...value, key: desired.key }; this.changed()
      }
      this.schedule()
    }
    const fail = () => {
      if (this.job?.seq !== seq) return
      this.worker?.terminate(); this.worker = undefined; this.sentContext = undefined
      finish({ error: true })
    }
    if (typeof Worker === 'undefined') {
      try { finish(economicDetail(this.game, desired.doc, desired.id, desired.compare)) } catch { fail() }
      return
    }
    try {
      this.worker ??= new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'economy' })
      this.worker.onmessage = ({ data }: MessageEvent<EconomicPreviewReply>) => {
        if (data.seq !== seq || this.job?.seq !== seq) return
        if (typeof data.performanceMs === 'number') {
          reportBackgroundPerformance('solve', data.performanceMs)
          clearTimeout(this.watchdog); this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        }
        else if (data.error) fail()
        else finish({ economy: data.economy, inspection: data.inspection, ...(data.baseline ? { baseline: data.baseline } : {}) })
      }
      const worker = this.worker
      this.worker.onerror = event => {
        event.preventDefault()
        if (this.worker !== worker) return
        worker.terminate(); this.worker = undefined; this.sentContext = undefined
        if (this.job?.seq === seq) finish({ error: true })
        else this.schedule()
      }
      this.watchdog = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
      const request: EconomicPreviewRequest = { seq, doc: desired.doc, id: desired.id, inspect: true }
      if (desired.compare) request.compare = true
      if (this.sentContext !== desired.context) {
        request.snapshot = analysisSnapshot(this.game)
        // Nested economic graphs keep separate geometry; their root alone is not a useful seed.
        const nested = (this.game.hasResearch('r.sub') || this.game.state.flags['tool.prim.sub'])
          && desired.doc.shapes.some(s => !s.guide && s.prim === 'sub')
        const cached = !nested && this.game.geometryCacheEntries().find(row => row.id === desired.id && sameDoc(row.doc, desired.doc))
        if (cached) { const { analysis, ...row } = cached; request.geometry = { ...row, preview: packPreview(seq, analysis) } }
      }
      this.worker.postMessage(request, request.geometry ? pointTransfers(request.geometry.preview.points) : []); this.sentContext = desired.context
    } catch { fail() }
  }
}
