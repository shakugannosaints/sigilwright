import Decimal from 'break_eternity.js'
import { Game, type CurveProofCacheEntry, type CurveScoreResult, type GeometryCacheEntry, type ProductionCacheEntry } from '../core/economy/game'
import { deserialize, serialize } from '../core/save/save'
import { designLibraryKey } from '../core/save/parts'
import { packPreview, type PreviewResult } from './studio/preview'
import { regionCacheStats } from '../core/geometry/regions'

export interface SimulationRequest {
  id: number; kind: 'prepare' | 'tick' | 'handoff' | 'begin' | 'advance' | 'skip'; now: number
  raw?: string; offline?: boolean; waiting?:number; dt?: number; onlineSeconds?: number; absent?: number
  fastOffline?: boolean
  /** The caller has adopted the preceding reply from this settlement. */
  reuseDesigns?: boolean
}
type StoredProduction = Omit<ProductionCacheEntry, 'shape'> & { shape: Omit<ProductionCacheEntry['shape'], 'economy'> & {
  economy?: Omit<NonNullable<ProductionCacheEntry['shape']['economy']>, 'output' | 'geometricFour' | 'total'> & {
    output: Record<string, string>; geometricFour: string; total: string
  }
} }
export interface SimulationReply {
  timings?: Record<string, number>
  id: number; raw: string; at: number; production: StoredProduction[]
  /** The snapshot takes its designs from the preceding checkpoint. */
  reuseDesigns?: boolean
  geometry?: (Omit<GeometryCacheEntry, 'analysis'> & { preview: PreviewResult })[]
  curves?:CurveScoreResult[]
  report?: { seconds: number; capped: boolean; gains: Record<string, string>; skippedSeconds?: number }
  progress?: {total:number;done:number}
  events: { type: string; payload: unknown }[]
}
const eventTypes = ['album:enshrine', 'ending', 'ley:named', 'rule:mastered', 'technique:learned', 'named:found',
  'research:done', 'upgrade:bought', 'star:lit', 'reforge', 'ascend', 'unity', 'ward:advance', 'trial:record',
  'design:saved', 'unlock', 'blueprint:change'] as const

/** The real settlement algorithm and its caches stay together throughout the title screen. */
export class SaveSimulationEngine {
  private game?: Game
  private cursor?:Generator<number,void>
  private events: SimulationReply['events'] = []
  private curveSeeds:CurveProofCacheEntry[]=[]
  seedCurveProofs(rows:CurveProofCacheEntry[]) {this.curveSeeds=rows}
  curveProofCacheEntries() {return this.game?.curveProofCacheEntries()??[]}
  compute(request: SimulationRequest): SimulationReply {
    const start = performance.now(), before = regionCacheStats(), timings: Record<string,number> = {}
    let stage = start
    const mark = (name:string) => { const now=performance.now();timings[name]=now-stage;stage=now }
    if (request.kind === 'prepare'||request.kind==='begin'||request.kind==='skip'&&request.raw!==undefined) {
      if (request.raw === undefined) throw new Error('Missing simulation save')
      const previous = this.game
      this.game = new Game(deserialize(request.raw))
      if (previous) {
        this.game.reuseAnalysisCaches(previous)
        for (const row of previous.productionCacheEntries()) this.game.rememberProductionCache(row)
      }
      this.cursor=undefined
      for (const type of eventTypes) this.game.bus.on(type, payload => this.events.push({ type,
        payload: ['reforge', 'ascend', 'unity'].includes(type) ? { ...(payload as object), gain: (payload as { gain: Decimal }).gain.toString() } : payload }))
    }
    const g = this.game
    if (!g) throw new Error('Missing simulation context')
    const beforeDesigns = request.reuseDesigns && (request.kind === 'advance' || request.kind === 'handoff')
      ? designLibraryKey(g.state.designs) : undefined
    this.events = []
    if(this.curveSeeds.length) {
      const seedAt=performance.now()
      timings.curveSeedRows=this.curveSeeds.reduce((n,row)=>n+Number(g.rememberCurveProof(row)),0)
      timings.curveSeedMs=performance.now()-seedAt
      this.curveSeeds=[]
    }
    mark('load')
    let report: SimulationReply['report']
    const arrivalPending = !!g.state.flags['ink.entryPending']
    if (arrivalPending) g.state.lastSeen = request.now
    const requestedAbsent=request.absent??(request.offline?(request.now-g.state.lastSeen)/1000:0)
    const absent=arrivalPending?0:requestedAbsent
    if (request.kind!=='begin'&&request.kind!=='advance'&&!g.state.speedrun && absent > (request.absent !== undefined ? 0 : 60) && g.state.designOrder.length) {
      const cap = g.stats.get('offline.cap') * 3600, seconds = Math.min(absent, cap)
      const gains = g.simulate(seconds, request.fastOffline)
      report = { seconds, capped: absent > cap, gains: Object.fromEntries(Object.entries(gains).map(([k, n]) => [k, n.toString()])) }
    }
    const queued=arrivalPending?0:absent>60?absent:Math.max(0,request.waiting??0)
    if(request.kind==='begin'&&!g.state.speedrun&&!g.state.offlineProgress&&g.state.designOrder.length&&queued>0) {
      const cap=g.stats.get('offline.cap')*3600,total=Math.min(queued,cap)
      g.state.offlineProgress={total,remaining:total,until:request.now,capped:queued>cap,started:false,
        ...(request.fastOffline ? {fast:true} : {}),before:Object.fromEntries(Object.entries(g.state.res).map(([id,n])=>[id,n.toString()]))}
      g.state.lastSeen=request.now
    }
    if(request.kind==='skip'&&g.state.offlineProgress) {
      const p=g.state.offlineProgress
      this.cursor=undefined
      g.settleAtCurrentRates(p.remaining)
      report={seconds:p.total,capped:p.capped,skippedSeconds:p.remaining,gains:Object.fromEntries(Object.entries(g.state.res).flatMap(([id,n])=>{const gain=n.sub(p.before[id]??0);return gain.gt(0)?[[id,gain.toString()]]:[]}))}
      delete g.state.offlineProgress
    }
    if(request.kind==='advance'&&g.state.offlineProgress) {
      const p=g.state.offlineProgress
      this.cursor??=g.tickSteps(p.remaining,0,p.started,p.fast)
      const start=performance.now()
      for(let steps=0;steps<2000;steps++) {
        const row=this.cursor.next()
        if(row.done) {
          report={seconds:p.total,capped:p.capped,gains:Object.fromEntries(Object.entries(g.state.res).flatMap(([id,n])=>{const gain=n.sub(p.before[id]??0);return gain.gt(0)?[[id,gain.toString()]]:[]}))}
          delete g.state.offlineProgress;this.cursor=undefined;break
        }
        p.started=true;p.remaining=Math.max(0,row.value)
        if(performance.now()-start>=100)break
      }
    }
    if (request.kind !== 'handoff' && !arrivalPending && !g.state.speedrun && request.dt) g.tick(request.dt, request.onlineSeconds)
    // Purchases at the end of a tick may invalidate its geometry. Finish that work here as well.
    mark('simulation')
    void g.produce
    mark('rates')
    const production = g.productionCacheEntries().map(({ shape, ...row }): StoredProduction => ({ ...row, shape: { ...shape,
      economy: shape.economy ? { ...shape.economy, output: Object.fromEntries(Object.entries(shape.economy.output).map(([k, n]) => [k, n.toString()])),
        geometricFour: shape.economy.geometricFour.toString(), total: shape.economy.total.toString() } : undefined } }))
    const handingOff=request.kind==='handoff'||!!g.state.speedrun
    mark('productionPack')
    if (handingOff) {
      const recognizeAt=performance.now()
      for (const row of g.geometryCacheEntries()) g.analysisFor(row.id)
      timings.recognition=performance.now()-recognizeAt
      // This fixed, read-only benchmark is needed by the first live automation
      // check too. Deliver its scores instead of recalculating on the UI thread.
      const curvesAt=performance.now()
      g.bestCurveP()
      timings.curveScores=performance.now()-curvesAt
    }
    mark('handoffPreparation')
    const geometry = handingOff ? g.geometryCacheEntries().map(({ analysis, ...row }) => ({ ...row,
      preview: packPreview(0, { ...analysis, curveQuality: analysis.curveQuality ?? g.peekCurveQuality(row.doc) }) })) : undefined
    mark('geometryPack')
    const p=g.state.offlineProgress
    const reuseDesigns = beforeDesigns !== undefined && beforeDesigns === designLibraryKey(g.state.designs)
    const raw = serialize(reuseDesigns ? { ...g.state, designs: {} } : g.state)
    mark('serialize')
    const after=regionCacheStats()
    Object.assign(timings,{total:performance.now()-start,regionHits:after.hits-before.hits,regionMisses:after.misses-before.misses,regionSolveMs:after.solveMs-before.solveMs})
    return { timings, progress:p?{total:p.total,done:p.total-p.remaining}:undefined,id: request.id, raw, reuseDesigns, at: request.now, production, geometry,
      curves:handingOff?g.curveScoreSnapshot():undefined, report, events: this.events }
  }
}
