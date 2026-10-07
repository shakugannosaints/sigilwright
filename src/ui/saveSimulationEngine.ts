import Decimal from 'break_eternity.js'
import { Game, type CurveScoreResult, type GeometryCacheEntry, type ProductionCacheEntry } from '../core/economy/game'
import { deserialize, serialize } from '../core/save/save'
import { packPreview, type PreviewResult } from './studio/preview'

export interface SimulationRequest {
  id: number; kind: 'prepare' | 'tick' | 'handoff'; now: number
  raw?: string; offline?: boolean; dt?: number; onlineSeconds?: number; absent?: number
}
type StoredProduction = Omit<ProductionCacheEntry, 'shape'> & { shape: Omit<ProductionCacheEntry['shape'], 'economy'> & {
  economy?: { output: Record<string, string>; geometricFour: string; total: string }
} }
export interface SimulationReply {
  id: number; raw: string; at: number; production: StoredProduction[]
  geometry?: (Omit<GeometryCacheEntry, 'analysis'> & { preview: PreviewResult })[]
  curves?:CurveScoreResult[]
  report?: { seconds: number; capped: boolean; gains: Record<string, string> }
  events: { type: string; payload: unknown }[]
}
const eventTypes = ['album:enshrine', 'ending', 'ley:named', 'rule:mastered', 'technique:learned', 'named:found',
  'research:done', 'upgrade:bought', 'star:lit', 'reforge', 'ascend', 'unity', 'ward:advance', 'trial:record',
  'design:saved', 'unlock', 'blueprint:change'] as const

/** The real settlement algorithm and its caches stay together throughout the title screen. */
export class SaveSimulationEngine {
  private game?: Game
  private events: SimulationReply['events'] = []
  compute(request: SimulationRequest): SimulationReply {
    if (request.kind === 'prepare') {
      if (request.raw === undefined) throw new Error('Missing simulation save')
      this.game = new Game(deserialize(request.raw))
      for (const type of eventTypes) this.game.bus.on(type, payload => this.events.push({ type,
        payload: ['reforge', 'ascend', 'unity'].includes(type) ? { ...(payload as object), gain: (payload as { gain: Decimal }).gain.toString() } : payload }))
    }
    const g = this.game
    if (!g) throw new Error('Missing simulation context')
    this.events = []
    let report: SimulationReply['report']
    const absent = request.absent ?? (request.offline ? (request.now - g.state.lastSeen) / 1000 : 0)
    if (!g.state.speedrun && absent > (request.absent !== undefined ? 0 : 60) && g.state.designOrder.length) {
      const cap = g.stats.get('offline.cap') * 3600, seconds = Math.min(absent, cap)
      const gains = g.simulate(seconds)
      report = { seconds, capped: absent > cap, gains: Object.fromEntries(Object.entries(gains).map(([k, n]) => [k, n.toString()])) }
    }
    if (request.kind !== 'handoff' && !g.state.speedrun && request.dt) g.tick(request.dt, request.onlineSeconds)
    // Purchases at the end of a tick may invalidate its geometry. Finish that work here as well.
    void g.produce
    const production = g.productionCacheEntries().map(({ shape, ...row }): StoredProduction => ({ ...row, shape: { ...shape,
      economy: shape.economy ? { output: Object.fromEntries(Object.entries(shape.economy.output).map(([k, n]) => [k, n.toString()])),
        geometricFour: shape.economy.geometricFour.toString(), total: shape.economy.total.toString() } : undefined } }))
    const handingOff=request.kind==='handoff'||!!g.state.speedrun
    if(handingOff)for(const row of g.geometryCacheEntries())g.analysisFor(row.id)
    const geometry = handingOff ? g.geometryCacheEntries().map(({ analysis, ...row }) => ({ ...row, preview: packPreview(0, analysis) })) : undefined
    return { id: request.id, raw: serialize(g.state), at: request.now, production, geometry,
      curves:handingOff?g.curveScoreSnapshot():undefined, report, events: this.events }
  }
}
