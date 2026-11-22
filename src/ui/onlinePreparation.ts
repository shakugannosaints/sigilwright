import { Game, PREPARED_PRODUCTION_BYTES, type ProductionCacheEntry } from '../core/economy/game'
import { restoreSaveSnapshot } from '../core/save/save'
import { serialize } from '../core/save/save'
import type { GameState } from '../core/economy/types'
import type { SigilDoc } from '../core/sigil/types'
import type { SpeedrunState } from '../core/economy/speedrun'
import { adoptShellCaches, packShell, unpackShell, type ShellDisplay, type ShellPayload } from './shell/shellPreview'

export interface OnlinePreparationRequest { id: number; raw: string; horizon: number; seed?: ShellPayload; kind?: 'tick'; onlineSeconds?: number; reuseDesigns?: boolean }
export interface OnlinePreparationReply { id: number; wire?: string; ms?: number; error?: string; tick?: string }
interface TickPatch {
  changed: Record<string, unknown>; removed: string[]; events: { type: string; payload: unknown }[]
  invalidate?: 'stats' | 'flow'
  speedrun?: { start: number; meta: Omit<SpeedrunState, 'steps'>; steps: SpeedrunState['steps'] }
}
const documentIds = new WeakMap<SigilDoc, number>()
let nextDocumentId = 0
function documentId(doc: SigilDoc): number {
  let id = documentIds.get(doc)
  if (id === undefined) { id = ++nextDocumentId; documentIds.set(doc, id) }
  return id
}
/** Published drawing bodies are immutable. Include metadata and historical editions,
 * including a replaced body whose numeric revision happens to match. */
export function onlineDesignKey(designs: GameState['designs']): string {
  return JSON.stringify(Object.entries(designs).map(([id, { doc, history, ...metadata }]) =>
    [id, metadata, documentId(doc), history.map(({ doc, rev, at }) => [documentId(doc), rev, at])]))
}
/** Drawings are checked separately. Saving and editor selection may change during a job. */
export function onlineTickKey(state: GameState): string {
  const { lastSeen: _lastSeen, studioDraft: _studioDraft, designs: _designs, ...input } = state
  return serialize(Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b))) as unknown as GameState)
}
export function applyOnlineTick(g: Game, wire: string, rows: ProductionCacheEntry[], beforeEvents?: () => void): void {
  const patch = unpackShell<TickPatch>(wire)
  if (!patch || !patch.changed || !Array.isArray(patch.removed) || !Array.isArray(patch.events)) throw new Error('Invalid tick patch')
  if (patch.speedrun && g.state.speedrun?.steps.length !== patch.speedrun.start) throw new Error('Speedrun log changed')
  for (const key of patch.removed) delete (g.state as unknown as Record<string, unknown>)[key]
  for (const [key, value] of Object.entries(patch.changed)) Object.defineProperty(g.state, key, { value, writable: true, configurable: true, enumerable: true })
  if (patch.speedrun) {
    const run = g.state.speedrun!, { meta, steps } = patch.speedrun
    for (const key of Object.keys(run)) if (key !== 'steps' && !(key in meta)) delete (run as unknown as Record<string, unknown>)[key]
    Object.assign(run, meta); run.steps.push(...steps)
  }
  if (patch.invalidate) g.invalidate(patch.invalidate, false)
  for (const row of rows) g.rememberProductionCache(row)
  beforeEvents?.()
  g.replayEvents(patch.events)
}
/** Oversized cache entries are optional; never turn a handoff budget into a
 * stalled valid save or a partial credited production result. */
export function onlinePreparationWire(rows: ProductionCacheEntry[], budget = PREPARED_PRODUCTION_BYTES * 2): string {
  const wire = packShell(rows)
  if (wire.length * 2 <= budget) return wire
  const kept: string[] = []
  let bytes = 4
  for (const row of rows) {
    const item = packShell(row), size = item.length * 2 + (kept.length ? 2 : 0)
    if (bytes + size <= budget) { kept.push(item); bytes += size }
  }
  return `[${kept.join(',')}]`
}
/** A forecast supplies only bounded scalar caches. The real Game still credits
 * production, pays purchases, records events and chooses every action itself. */
export class OnlinePreparationEngine {
  private previous?: Game
  private savedDesigns?: string
  prepare(request: OnlinePreparationRequest): OnlinePreparationReply {
    if (!Number.isFinite(request.horizon) || request.horizon <= 0 || request.horizon > 5) throw new Error('Invalid preparation interval')
    const start = performance.now(), g = new Game()
    g.state = restoreSaveSnapshot(request.raw)
    if (request.reuseDesigns) {
      if (!this.savedDesigns) throw new Error('Missing online drawing library')
      g.state.designs = JSON.parse(this.savedDesigns)
    } else {
      // Keep the original input even if automation edits the speculative Game.
      this.savedDesigns = JSON.stringify(g.state.designs)
    }
    g.invalidate()
    if (this.previous) g.reuseAnalysisCaches(this.previous)
    if (request.seed) adoptShellCaches(g, unpackShell<ShellDisplay>(request.seed))
    if (request.kind === 'tick') return this.tick(g, request, start)
    const rows = g.collectProductionCaches(() => { g.tick(request.horizon, request.horizon); void g.produce })
    this.previous = g
    const wire = onlinePreparationWire(rows)
    return { id: request.id, wire, ms: performance.now() - start }
  }
  private tick(g: Game, request: OnlinePreparationRequest, start: number): OnlinePreparationReply {
    if (!Number.isFinite(request.onlineSeconds) || request.onlineSeconds! < 0) throw new Error('Invalid online clock')
    const fieldKey = (key: string, value: unknown) => key === 'designs' ? onlineDesignKey(g.state.designs) : packShell(value)
    const before = new Map(Object.entries(g.state).map(([key, value]) => [key, fieldKey(key, value)]))
    const initialRun = g.state.speedrun, initialSteps = initialRun?.steps.length ?? 0
    const events: TickPatch['events'] = [], emit = g.bus.emit.bind(g.bus), invalidate = g.invalidate.bind(g)
    let invalidation: TickPatch['invalidate']
    g.bus.emit = (type, payload) => { events.push({ type: String(type), payload }); return emit(type, payload) }
    g.invalidate = (what = 'stats', notify = true) => { if (what === 'stats' || !invalidation) invalidation = what; return invalidate(what, notify) }
    const rows = g.collectProductionCaches(() => { g.tick(request.horizon, request.onlineSeconds); void g.produce })
    const changed: TickPatch['changed'] = {}, removed = [...before.keys()].filter(key => key !== 'lastSeen' && !(key in g.state))
    for (const [key, value] of Object.entries(g.state)) if (key !== 'lastSeen' && before.get(key) !== fieldKey(key, value)) changed[key] = value
    let speedrun: TickPatch['speedrun']
    if (initialRun && g.state.speedrun && g.state.speedrun.steps.length >= initialSteps) {
      const { steps, ...meta } = g.state.speedrun
      speedrun = { start: initialSteps, meta, steps: steps.slice(initialSteps) }; delete changed.speedrun
    }
    this.previous = g
    return { id: request.id, wire: onlinePreparationWire(rows), ms: performance.now() - start,
      tick: packShell({ changed, removed, events, invalidate: invalidation, speedrun } satisfies TickPatch) }
  }
}
export function unpackOnlinePreparation(wire: string): ProductionCacheEntry[] {
  if (wire.length * 2 > PREPARED_PRODUCTION_BYTES * 2) throw new Error('Preparation payload exceeds budget')
  const rows = unpackShell<ProductionCacheEntry[]>(wire)
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== 'string' || typeof row.key !== 'string'
    || !Array.isArray(row.doc?.shapes) || !row.references || !row.shape)) throw new Error('Invalid prepared production')
  return rows
}
