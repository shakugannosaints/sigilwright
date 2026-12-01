import Decimal from 'break_eternity.js'
import { Game, type ProductionCacheEntry } from '../core/economy/game'
import { restoreSaveSnapshot } from '../core/save/save'
import { validateSynchronousSimulation } from '../core/save/validate'
import { unpackPreview } from './studio/preview'
import { SaveSimulationEngine, type SimulationReply, type SimulationRequest } from './saveSimulationEngine'
import { t } from '../i18n'
import { rememberProductionSummary } from './blueprint/librarySummaries'
export { SaveSimulationEngine, type SimulationReply, type SimulationRequest } from './saveSimulationEngine'

export const SAVE_SIMULATION_TIMEOUT_MS = 60_000

export function adoptSimulation(g: Game, reply: SimulationReply): void {
  const guide = g.state.guide, lastSeen = g.state.lastSeen
  const previous = g.state, next = restoreSaveSnapshot(reply.raw)
  // Keep immutable library identities so ordinary autosaves still capture only changed records.
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  for (const [id, d] of Object.entries(next.designs)) if (previous.designs[id] && same(previous.designs[id], d)) next.designs[id] = previous.designs[id]
  if (reply.reuseDesigns) next.designs = previous.designs
  if (same(next.designOrder, previous.designOrder)) next.designOrder = previous.designOrder
  if (same(next.studioDraft, previous.studioDraft)) next.studioDraft = previous.studioDraft
  next.album = next.album.map((entry, i) => same(entry, previous.album[i]) ? previous.album[i] : entry)
  g.state = next
  // Onboarding preferences can be edited in Settings while settlement runs.
  g.state.guide = guide
  g.state.lastSeen = Math.max(g.state.lastSeen, lastSeen)
  g.invalidate('stats')
  for (const row of reply.production) {
    const e = row.shape.economy
    const shape: ProductionCacheEntry['shape'] = { ...row.shape, economy: e ? { ...e,
      output: Object.fromEntries(Object.entries(e.output).map(([k, n]) => [k, new Decimal(n)])) as NonNullable<ProductionCacheEntry['shape']['economy']>['output'],
      geometricFour: new Decimal(e.geometricFour), total: new Decimal(e.total),
    } : undefined }
    g.rememberProductionCache({ ...row, shape })
  }
  for (const row of reply.geometry ?? []) g.rememberGeometryCache({ ...row, analysis: unpackPreview(row.preview) })
  for(const row of reply.curves??[])g.rememberCurveScore(row)
  for (const row of reply.geometry ?? []) rememberProductionSummary(g, row.id)
  // Speedruns never tick in this session. Normal-mode core event observers only record speedruns.
  emitSimulationEvents(g, reply)
  g.bus.emit('tick', 0)
}
export function emitSimulationEvents(g: Game, reply: SimulationReply): void {
  for (const { type, payload } of reply.events) {
    const p = ['reforge', 'ascend', 'unity'].includes(type) ? { ...(payload as object), gain: new Decimal((payload as { gain: string }).gain) } : payload
    g.bus.emit(type, p)
  }
}

/** No timed-out or failed background settlement is retried synchronously. */
export function createSaveSimulation() {
  let worker: Worker | undefined, engine: SaveSimulationEngine | undefined, sequence = 0, stopped = false, raw: string | undefined
  let job: { id: number; resolve: (reply: SimulationReply) => void; reject: (e: unknown) => void; timer: ReturnType<typeof setTimeout> } | undefined
  const fail = (error: Error) => {
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = undefined }
    if (job) { clearTimeout(job.timer); job.reject(error); job = undefined }
    stopped = true
  }
  const send = async (request: Omit<SimulationRequest, 'id'>): Promise<SimulationReply> => {
    if (stopped) throw new Error(t('save.load.cancelled'))
    if (job) throw new Error('Save simulation is busy')
    if (request.raw !== undefined) raw = request.raw
    if (!worker && !engine) {
      if (typeof Worker !== 'undefined') {
        try { worker = new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module', name: 'saveLoad' }) }
        catch { /* Only a small, bounded compatibility state can run without a worker. */ }
      }
      if (worker) {
        worker.onmessage = ({ data }: MessageEvent<SimulationReply & { error?: string }>) => {
          if (!job || data.id !== job.id) return
          if (data.error || typeof data.raw !== 'string' || !Array.isArray(data.production)) { fail(new Error(data.error ?? 'bad simulation response')); return }
          const pending = job; job = undefined; clearTimeout(pending.timer); pending.resolve(data)
        }
        worker.onerror = () => fail(new Error(t('save.prepare.failed')))
        worker.onmessageerror = () => fail(new Error(t('save.prepare.failed')))
      } else engine = new SaveSimulationEngine()
    }
    if (engine) {
      if (raw === undefined) throw new Error('Missing simulation save')
      validateSynchronousSimulation(raw, request.kind === 'skip' ? 0 : JSON.parse(raw).offlineProgress?.remaining ?? request.absent ?? (request.offline ? Math.max(0, (request.now - JSON.parse(raw).lastSeen) / 1000) : request.dt ?? 0))
      // The next synchronous size/work check needs the complete save.
      const result = engine.compute({ ...request, id: ++sequence, reuseDesigns: false }); raw = result.raw
      return result
    }
    return new Promise((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => fail(new Error(t('save.prepare.timeout'))), SAVE_SIMULATION_TIMEOUT_MS)
      job = { id, resolve, reject, timer }
      try { worker!.postMessage({ ...request, id }) } catch { fail(new Error(t('save.prepare.failed'))) }
    })
  }
  return { send, background:()=>!!worker, dispose() { fail(new Error(t('save.load.cancelled'))) } }
}
