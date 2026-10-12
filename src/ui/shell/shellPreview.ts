import Decimal from 'break_eternity.js'
import type { Game, ProductionCacheEntry, GeometryCacheEntry, CurveScoreResult, ProcessingCacheEntry } from '../../core/economy/game'
import type { GameState } from '../../core/economy/types'
import type { ResetLayer } from '../../core/economy/reset'
import { deserialize } from '../../core/save/save'
import { pinInfo, type PinInfo } from '../../core/economy/pin'
import { blueprintPreviewKey } from '../blueprint/blueprintPreview'
import { packPreview, unpackPreview, type PreviewResult } from '../studio/preview'
import { processingPreparations } from '../../core/ink/production'

export interface ShellDisplay {
  rates: Record<string, Decimal>
  reforge: { gain: Decimal; can: boolean; pastPeak: boolean; peak: Decimal }
  ascend: { gain: Decimal; can: boolean; total: Decimal }
  unity: { gain: Decimal; can: boolean; crowns: Decimal; p: number }
  forecasts: Record<ResetLayer, ReturnType<Game['prestigePreview']>>
  requirements: ReturnType<Game['wardRequirements']>
  pin?: PinInfo
  production?: ProductionCacheEntry[]
  processing?: ProcessingCacheEntry[]
  curves?: CurveScoreResult[]
  geometry?: (Omit<GeometryCacheEntry, 'analysis'> & { preview: PreviewResult })[]
}
export type ShellFrame = Pick<GameState, 'res' | 'run' | 'life' | 'prestige' | 'automationPhase' | 'inkWorld'> & { queued: Record<string, number> }
export function shellPreviewKey(g: Game) {
  return JSON.stringify([blueprintPreviewKey(g), g.state.ward, g.state.research, g.state.researchLv,
    g.state.upgrades, g.state.stars, g.state.flags, g.state.pin, g.state.automation, g.state.familiars])
}
/** Only settled display values cross this wire; never adopt them as Game state. */
export function packShell(value: unknown): string {
  const convert = (v: unknown): unknown => v instanceof Decimal ? { $decimal: v.toString() }
    : v instanceof Float64Array || v instanceof Float32Array || v instanceof Uint32Array ? { $typed: v.constructor.name, values: Array.from(v) }
    : typeof v === 'number' && !Number.isFinite(v) ? { $number: String(v) }
      : Array.isArray(v) ? v.map(convert)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k,x]) => [k,convert(x)])) : v
  return JSON.stringify(convert(value))
}
export function unpackShell<T>(wire: string): T {
  return JSON.parse(wire, (_key, v) => v && typeof v === 'object' && v.$typed === 'Float64Array' ? new Float64Array(v.values)
    : v && typeof v === 'object' && v.$typed === 'Float32Array' ? new Float32Array(v.values)
    : v && typeof v === 'object' && v.$typed === 'Uint32Array' ? new Uint32Array(v.values)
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
export interface ShellRequest { seq: number; key: string; snapshot?: string; inventory?: string; knownCaches?: ShellCacheKeys }
export class ShellPreviewEngine {
  private game?: Game
  evaluate(request: ShellRequest) {
    const g = request.snapshot ? new (this.Game)(deserialize(request.snapshot)) : this.game
    if (!g) throw new Error('Shell display requires an initial snapshot')
    if (request.inventory) {
      const { queued, ...frame } = unpackShell<ShellFrame>(request.inventory)
      Object.assign(g.state, frame)
      for (const n of g.state.blueprint.nodes) if (Object.hasOwn(queued, n.id)) n.cfg = { ...n.cfg, queued: queued[n.id] }
      // Material availability affects ink rate. Ordinary warm flow is unchanged.
      if (g.state.inkWorld) g.invalidate('flow')
    }
    if (shellPreviewKey(g) !== request.key) throw new Error('Shell display context mismatch')
    if (this.game && g !== this.game) g.reuseAnalysisCaches(this.game)
    this.game = g
    const gain = g.reforgeGain(), rate = g.reforgeRate(), peak = g.reforgePeak()
    const preview: ShellDisplay = {
      rates: g.produce,
      reforge: { gain, can: g.canReforge(), pastPeak: peak.gt(0) && rate.lt(peak.mul(.95)), peak },
      ascend: { gain: g.ascendGain(), can: g.canAscend(), total: g.prestigeInput('ascend') },
      unity: { gain: g.unityGain(), can: g.canUnify(), crowns: g.prestigeInput('unity'), p: g.bestCurveP() },
      forecasts: Object.fromEntries(['reforge', 'ascend', 'unity'].map(layer => [layer, g.prestigePreview(layer as ResetLayer, { recovery: false })])) as ShellDisplay['forecasts'],
      requirements: g.wardRequirements(), pin: pinInfo(g),
    }
    // Send immutable scalar caches only on semantic changes. Native tick still
    // solves its own flow; it can reuse verified expensive drawing computations.
    if (request.snapshot) {
      // Prewarm queued/automatic processing even when currently unfed: inventory
      // changes may start them without changing the drawing/context key.
      for (const { id, recipe } of processingPreparations(g)) g.processingShape(id, recipe)
      for (const row of g.geometryCacheEntries()) g.analysisFor(row.id)
      const known = request.knownCaches
      preview.production = g.productionCacheEntries().filter(row => known?.production?.[row.id] !== row.key)
      preview.curves = g.curveScoreSnapshot().filter(row => known?.curves?.[row.id] !== row.key)
      preview.processing = g.processingCacheEntries().filter(row => known?.processing?.[`${row.id}:${row.recipe}`] !== row.key)
      preview.geometry = g.geometryCacheEntries().filter(row => {
        const have = known?.geometry?.[row.id]
        return have?.key !== row.key || have.recognized !== row.recognized
      }).map(({ analysis, ...row }) => ({ ...row, preview: packPreview(0, analysis) }))
    }
    return { seq: request.seq, key: request.key, preview: packShell(preview) }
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
