import Decimal from 'break_eternity.js'
import type { Game, ProductionCacheEntry, GeometryCacheEntry, CurveScoreResult, ProcessingCacheEntry } from '../../core/economy/game'
import type { GameState } from '../../core/economy/types'
import type { ResetLayer } from '../../core/economy/reset'
import { deserialize } from '../../core/save/save'
import { pinInfo, type PinInfo } from '../../core/economy/pin'
import { blueprintPreviewKey, computeBlueprintPreview, unpackBlueprintPreview, type BlueprintDisplay } from '../blueprint/blueprintPreview'
import { packPreview, unpackPreview, pointTransfers, type PreviewResult } from '../studio/preview'
import { processingPreparations } from '../../core/ink/production'

export interface ShellDisplay {
  rates: Record<string, Decimal>
  blueprint?: { key: string; display: BlueprintDisplay }
  reforge?: { gain: Decimal; can: boolean; pastPeak: boolean; peak: Decimal }
  ascend?: { gain: Decimal; can: boolean; total: Decimal }
  unity?: { gain: Decimal; can: boolean; crowns: Decimal; p: number }
  forecasts: Partial<Record<ResetLayer, ReturnType<Game['prestigePreview']>>>
  requirements?: ReturnType<Game['wardRequirements']>
  pin?: PinInfo
  production?: ProductionCacheEntry[]
  processing?: ProcessingCacheEntry[]
  curves?: CurveScoreResult[]
  geometry?: (Omit<GeometryCacheEntry, 'analysis'> & { preview: PreviewResult })[]
}
export type ShellFrame = Pick<GameState, 'res' | 'run' | 'life' | 'prestige' | 'automationPhase' | 'inkWorld'> & { queued: Record<string, number> }
export type ShellDemand = 'base' | 'full' | ResetLayer
/** Keep the numeric geometry graph and point buffers out of the Decimal JSON codec. */
export type ShellPayload = string | { display: string; geometry: NonNullable<ShellDisplay['geometry']> }
export function shellTransfers(wire: ShellPayload): Transferable[] {
  return typeof wire === 'string' ? [] : [...new Set(wire.geometry.flatMap(row => pointTransfers(row.preview.points)))]
}
export function shellPreviewKey(g: Game, demand: ShellDemand = 'full') {
  return JSON.stringify([blueprintPreviewKey(g), g.state.ward, g.state.research, g.state.researchLv,
    g.state.upgrades, g.state.stars, g.state.flags, g.state.pin, g.state.automation, g.state.familiars, demand])
}
/** Only settled display values cross this wire; never adopt them as Game state. */
export function packShell(value: unknown): string {
  const convert = (v: unknown): unknown => v instanceof Decimal ? { $decimal: v.toString() }
    : v instanceof Map ? { $map: Array.from(v, ([k,x]) => [convert(k),convert(x)]) }
    : v instanceof Set ? { $set: Array.from(v,convert) }
    : v instanceof Float64Array || v instanceof Float32Array || v instanceof Uint32Array ? { $typed: v.constructor.name, values: Array.from(v,convert) }
    : typeof v === 'number' && !Number.isFinite(v) ? { $number: String(v) }
      : Array.isArray(v) ? v.map(convert)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k,x]) => [k,convert(x)])) : v
  return JSON.stringify(convert(value))
}
export function unpackShell<T>(wire: ShellPayload): T {
  if (typeof wire !== 'string') return { ...unpackShell<object>(wire.display), geometry: wire.geometry } as T
  return JSON.parse(wire, (_key, v) => v && typeof v === 'object' && v.$typed === 'Float64Array' ? new Float64Array(v.values)
    : v && typeof v === 'object' && v.$typed === 'Float32Array' ? new Float32Array(v.values)
    : v && typeof v === 'object' && v.$typed === 'Uint32Array' ? new Uint32Array(v.values)
    : v && typeof v === 'object' && Array.isArray(v.$map) ? new Map(v.$map)
    : v && typeof v === 'object' && Array.isArray(v.$set) ? new Set(v.$set)
    : v && typeof v === 'object' && '$decimal' in v ? new Decimal(v.$decimal)
    : v && typeof v === 'object' && '$number' in v ? Number(v.$number) : v)
}
export function shellFrame(g: Game): string {
  const { res, run, life, prestige, automationPhase, inkWorld } = g.state
  const queued = Object.fromEntries(g.state.blueprint.nodes.filter(n => n.cfg?.queued !== undefined).map(n => [n.id, n.cfg!.queued]))
  return packShell({ res, run, life, prestige, automationPhase, inkWorld, queued })
}
export interface ShellCacheKeys {
  production: Record<string, string>; processing: Record<string, string>; curves: Record<string, string>
  geometry: Record<string, { key: string; recognized: boolean }>
}
/** Cache presence is acknowledged by the receiving owner, never inferred from
 * what a worker sent earlier: eviction or failed adoption must be recoverable. */
export function knownShellCaches(g: Game): ShellCacheKeys {
  return {
    production: Object.fromEntries(g.productionCacheEntries().map(r => [r.id, r.key])),
    processing: Object.fromEntries(g.processingCacheEntries().map(r => [`${r.id}:${r.recipe}`, r.key])),
    curves: Object.fromEntries(g.curveScoreSnapshot().map(r => [r.id, r.key])),
    geometry: Object.fromEntries(g.geometryCacheEntries().map(r => [r.id, { key: r.key, recognized: r.recognized }])),
  }
}
function deployedGeometryIds(g: Game) {
  const needed = new Set(g.state.blueprint.nodes.flatMap(n => n.design ? [n.design] : []))
  for (const id of [...needed]) {
    const doc = g.state.designs[id]?.doc
    if (doc) for (const ref of g.referencedDesignKey(doc).split(',').filter(Boolean)) needed.add(ref.slice(0, ref.indexOf(':')))
  }
  return needed
}
/** Read only existing entries: preparing a seed must never start a live solve.
 * packPreview owns fresh point buffers, so transfer leaves authority caches intact. */
export function shellCacheSeed(g: Game, demand: ShellDemand = 'full', sentGeometry?: WeakSet<GeometryCacheEntry['analysis']>) {
  const needed = deployedGeometryIds(g)
  const geometryRows = g.geometryCacheEntries().filter(row => needed.has(row.id) && !sentGeometry?.has(row.analysis))
  const geometry = geometryRows.map(({analysis,...row}) => ({...row,preview:packPreview(0,analysis)}))
  const production = g.productionCacheEntries().filter(row => needed.has(row.id))
  const display = packShell({ production,
    processing:g.processingCacheEntries(), curves:g.curveScoreSnapshot() })
  const wire: ShellPayload = {display,geometry}
  return { fields:{ seed:{key:shellPreviewKey(g,demand),wire}, knownCaches:knownShellCaches(g) }, transfers:shellTransfers(wire),
    seededGeometry: geometryRows.map(row => row.analysis) }
}
export interface ShellRequest { seq: number; key: string; snapshot?: string; inventory?: string; knownCaches?: ShellCacheKeys; demand?: ShellDemand; seed?: {key:string;wire:ShellPayload} }
export class ShellPreviewEngine {
  private game?: Game
  evaluate(request: ShellRequest) {
    let reply: ReturnType<ShellPreviewEngine['reply']> | undefined
    let display: ShellDisplay | undefined
    const caches: Pick<ShellDisplay,'production'|'processing'|'curves'|'geometry'> = {}
    const merge = <T extends {id:string;recipe?:string}>(a:T[]|undefined,b:T[]|undefined) =>
      [...new Map([...(a??[]),...(b??[])].map(row=>[`${row.id}:${row.recipe??''}`,row])).values()]
    for (const next of this.evaluateSteps(request)) {
      reply = next; display = unpackShell<ShellDisplay>(next.preview)
      caches.production = merge(caches.production,display.production); caches.processing = merge(caches.processing,display.processing)
      caches.curves = merge(caches.curves,display.curves); caches.geometry = merge(caches.geometry,display.geometry)
    }
    return {...reply!,preview:packShell({...display!,...caches})}
  }
  private reply(request: ShellRequest, display: ShellDisplay, timings: Record<string, number>, partial: boolean, cacheOnly = false) {
    const start = performance.now(), {geometry,...small} = display
    const wire: ShellPayload = geometry?.length ? {display:packShell(small),geometry} : packShell(display)
    return { seq: request.seq, key: request.key, preview: wire, partial, cacheOnly, timings: { ...timings, pack: performance.now() - start } }
  }
  private *cacheReplies(request: ShellRequest, display: ShellDisplay, timings: Record<string,number>) {
    const {geometry,...small} = display
    // Scalars are adopted first. Each drawing then gets its own event-loop task;
    // transferring fresh packed point buffers never detaches engine caches.
    yield this.reply(request,small,timings,true,true)
    for(const row of geometry??[])yield this.reply(request,{rates:display.rates,forecasts:{},geometry:[row]},timings,true,true)
  }
  *evaluateSteps(request: ShellRequest) {
    const cold = !this.game
    const timings: Record<string, number> = {}
    const timed = <T>(stage: string, work: () => T): T => { const start = performance.now(); try { return work() } finally { timings[stage] = performance.now() - start } }
    const g = timed('load', () => request.snapshot ? new (this.Game)(deserialize(request.snapshot)) : this.game)
    if (!g) throw new Error('Shell display requires an initial snapshot')
    if (request.inventory) {
      const { queued, ...frame } = unpackShell<ShellFrame>(request.inventory)
      Object.assign(g.state, frame)
      for (const n of g.state.blueprint.nodes) if (Object.hasOwn(queued, n.id)) n.cfg = { ...n.cfg, queued: queued[n.id] }
      // Material availability affects ink rate. Ordinary warm flow is unchanged.
      if (g.state.inkWorld) g.invalidate('flow')
    }
    const demand = request.demand ?? 'full'
    if (shellPreviewKey(g, demand) !== request.key) throw new Error('Shell display context mismatch')
    if (this.game && g !== this.game) timed('reuse', () => g.reuseAnalysisCaches(this.game!))
    // The envelope checks display context; each remember API separately checks
    // actual drawing/reference bodies, economic context and recipe. Misses solve normally.
    if (request.snapshot && request.seed?.key === request.key)
      timed('seed', () => adoptShellCaches(g, unpackShell<ShellDisplay>(request.seed!.wire)))
    this.game = g
    const preview: ShellDisplay = {
      rates: timed('rates', () => g.produce), forecasts: {},
      // Rates already solved this exact flow. Share its compact display instead
      // of starting another cold deployment solve in the blueprint Worker.
      blueprint: timed('blueprint', () => ({ key: blueprintPreviewKey(g), display: unpackBlueprintPreview(computeBlueprintPreview(g)) })),
    }
    // Production still needs cold drawing geometry. Once it is ready, publish
    // it before scanning additional library drawings for crystallization.
    // Warm inventory updates remain atomic so forecasts do not disappear and
    // restart their recovery workers on every resource tick.
    if (cold && request.snapshot) yield this.reply(request, preview, timings, true)
    let acknowledged = request.knownCaches
    const collect = () => {
    // Send immutable scalar caches only on semantic changes. Native tick still
    // solves its own flow; it can reuse verified expensive drawing computations.
    if (request.snapshot) {
      const start = performance.now()
      // Prewarm queued/automatic processing even when currently unfed: inventory
      // changes may start them without changing the drawing/context key.
      for (const { id, recipe } of processingPreparations(g)) g.processingShape(id, recipe)
      for (const row of g.geometryCacheEntries()) g.analysisFor(row.id)
      const known = acknowledged
      preview.production = g.productionCacheEntries().filter(row => known?.production?.[row.id] !== row.key)
      preview.curves = g.curveScoreSnapshot().filter(row => known?.curves?.[row.id] !== row.key)
      preview.processing = g.processingCacheEntries().filter(row => known?.processing?.[`${row.id}:${row.recipe}`] !== row.key)
      // UI handoffs retain deployed geometry and its reference closure. Cold
      // unrelated library graphs must not block the early-resource reply.
      const needed = deployedGeometryIds(g)
      preview.geometry = g.geometryCacheEntries().filter(row => {
        if (request.demand !== undefined && !needed.has(row.id)) return false
        const have = known?.geometry?.[row.id]
        return have?.key !== row.key || have.recognized !== row.recognized
      }).map(({ analysis, ...row }) => ({ ...row, preview: packPreview(0, analysis) }))
      timings.caches = performance.now() - start
    }
    }
    // Warm authority caches can be adopted while the slower payout is pending.
    if (cold && request.snapshot) {
    collect()
    yield* this.cacheReplies(request,preview,timings)
    acknowledged = {
      production: { ...acknowledged?.production, ...Object.fromEntries((preview.production ?? []).map(r => [r.id,r.key])) },
      processing: { ...acknowledged?.processing, ...Object.fromEntries((preview.processing ?? []).map(r => [`${r.id}:${r.recipe}`,r.key])) },
      curves: { ...acknowledged?.curves, ...Object.fromEntries((preview.curves ?? []).map(r => [r.id,r.key])) },
      geometry: { ...acknowledged?.geometry, ...Object.fromEntries((preview.geometry ?? []).map(r => [r.id,{key:r.key,recognized:r.recognized}])) },
    }
    delete preview.production; delete preview.processing; delete preview.geometry; delete preview.curves
    }
    preview.reforge = timed('reforge', () => { const gain = g.reforgeGain(), rate = g.reforgeRate(), peak = g.reforgePeak(); return { gain, can: g.canReforge(), pastPeak: peak.gt(0) && rate.lt(peak.mul(.95)), peak } })
    if (demand === 'full' || demand === 'ascend' || demand === 'unity') preview.ascend = timed('ascend', () => ({ gain: g.ascendGain(), can: g.canAscend(), total: g.prestigeInput('ascend') }))
    if (demand === 'full' || demand === 'unity') preview.unity = timed('unity', () => ({ gain: g.unityGain(), can: g.canUnify(), crowns: g.prestigeInput('unity'), p: g.bestCurveP() }))
    const layers: ResetLayer[] = demand === 'full' ? ['reforge','ascend','unity'] : demand === 'base' ? [] : [demand]
    preview.forecasts = timed('forecasts', () => Object.fromEntries(layers.map(layer => [layer, g.prestigePreview(layer, { recovery: false })])))
    if (demand === 'full') preview.requirements = timed('requirements', () => g.wardRequirements())
    preview.pin = timed('pin', () => pinInfo(g))
    collect()
    if(preview.geometry?.length){
      yield* this.cacheReplies(request,preview,timings)
      delete preview.production;delete preview.processing;delete preview.geometry;delete preview.curves
    }
    yield this.reply(request, preview, timings, false)
  }
  constructor(private Game: typeof import('../../core/economy/game').Game) {}
}

export function adoptShellCaches(g: Game, display: ShellDisplay) {
  for (const row of display.production ?? []) g.rememberProductionCache(row)
  for (const row of display.processing ?? []) g.rememberProcessingCache(row)
  for (const row of display.curves ?? []) g.rememberCurveScore(row)
  for (const { preview, ...row } of display.geometry ?? []) g.rememberGeometryCache({ ...row, analysis: unpackPreview(preview) })
  delete display.production; delete display.processing; delete display.curves; delete display.geometry
}
