import { geometryDoc } from '../sigil/ops'
import { spatialCapabilities, spatialPermissionIssues } from '../spatial/permissions'
import { capabilitiesFromResearch } from '../spatial/capabilities'
import { dimensionChapter, newDimensionProgress } from '../spatial/chapter'
import { analyzeSpatialWorld, settleSpatialWorld, worldPosePermission } from '../spatial/world'
import { emptyWorldLayout, type SpatialWorldLayout, type WorldAnalysis } from '../spatial/worldTypes'
import { noticeSpatial, SPATIAL_EXPLORATIONS } from '../spatial/exploration'
import { settleDimensionProgress } from '../spatial/practices'
import { analyzeLey, type LeyAnalysis, type LeyCtx, type LeyPoint, type LeyState } from '../ley/ley'
import { captureLey, LEY_PRESET_LIMIT } from '../ley/presets'
import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { EventBus } from '../events/bus'
import { StatSheet, modValue, type Modifier } from '../stats/stats'
import { analyze, recognizeNamed } from '../sigil/analyze'
import { analyzeSpatial } from '../spatial/analyze'
import { isSpatial, emptySpatialDoc } from '../spatial/types'
import { spatialDependencies, addSpatial } from '../spatial/ops'
import { validDimensionReferences } from '../spatial/validate'
import { namedProgressReady } from '../sigil/named-visibility'
import type { CurioReward, CurioGrantResult } from '../sigil/defs'
import { BAL } from '../../content/economy/balance'
import { sameDoc, withPurpose } from '../sigil/ops'
import { designIdentities, subInfoFromAnalysis } from '../sigil/sub-contract'
import { EconomicSigils, settleEconomy, type ProductionShape } from '../sigil/economy'
import { inspectSubarray } from '../sigil/sub-inspection'
import { ReferenceGeometry } from '../sigil/reference-geometry'
import { subInfoBytes } from '../sigil/cache-weight'
import { remapDocument, validateDesignPackage, type DesignPackage } from '../save/designPackage'
import type { AnalyzeContext, SigilAnalysis, SigilDoc, SubInfo, Params } from '../sigil/types'
import Dec from 'break_eternity.js'
import type { DecimalSource } from '../math/format'
import { curveCost, sumCosts, affordableCount } from './cost'
import { discoverableResearch, discoveryResearchForRule, researchDiscoveryRuleIds } from './research-discovery'
import { actGoal, goalComplete, goalProgress, goalStatus, type ProgressGoal } from './goals'
import { solveBlueprint, wouldCycle, type FlowSolution } from '../graph/solve'
import { plus, type FlowAmount, type BPNode, type Blueprint, type Flow } from '../graph/types'
import { ELEMENTS,EXTENDED_FUSED_ELEMENTS,TERNARY_ELEMENTS } from '../sigil/types'
import { normalizeMergerInputs } from '../graph/routing'
import { newState } from './state'
import { deserialize } from '../save/save'
import { isRetiredInfinityResearch, retireInfinityState } from '../save/retiredInfinity'
import { retirePostInfinity,needsGraduationMigration } from '../save/retiredStage'
import { CAPABILITIES, chartPermanent, resetRateLog, type ResetLayer } from './reset'
import { creditPrestige } from './prestige-ledger'
import { scheduleSupply, weightedSupply, weightedFunding, type SupplyPlan } from './supply'
import type { GameState, NodeEnv, SnapSetDef, TrialDef, WardRequirement, StarSky, ResearchDef } from './types'
import { blueprintMeaning, SpeedrunRecorder, type SpeedrunActionType, type SpeedrunSource } from './speedrun'
import { inInkWorld, inkContext } from '../ink/progression'
import { planInkProduction, finishInkOrders, inkProductionWake, type InkProduction } from '../ink/production'
import { INK_IDS, type InkId } from '../ink/types'
import { analyzeProcessing, PROCESSING_CACHE_LIMIT, type ProcessingSummary } from '../ink/processing'
import { cleanInkDoc, validInkBands } from '../ink/pigment'
import { paintContext } from '../paint/progression'
import { SKY_CURRENCY } from './types'
import { applyPaintStar, isPaintSky, migratePaintStars } from '../paint/stars'
import { validDocumentPaint } from '../paint/profile'
import type { PaintResult } from '../paint/types'
import { checkProcessingTrial, processingTrialContext, type ProcessingTrialResult } from '../ink/trials'

export interface GameEvents extends Record<string, unknown> {
  'album:enshrine': { id: string }
  ending: { at: number }
  'dimension:ending': { at: number }
  'ink:entered': { id: string; resources: Record<string, string> }
  'ley:named': { id: string; reward?: CurioGrantResult }
  change: void
  tick: number
  'rule:mastered': { rule: string; via: 'explore' | 'research' }
  'technique:learned': { id: string }
  'named:found': { id: string; reward?: CurioGrantResult }
  'named:discovered': { id: string; ley: boolean }
  'research:done': { id: string; level: number }
  'research:discovered': { research: string; rule: string }
  'upgrade:bought': { id: string; level: number }
  'star:lit': { id: string }
  reforge: { gain: Decimal }
  ascend: { gain: Decimal }
  unity: { gain: Decimal }
  'ward:advance': { tier: number }
  'trial:record': { id: string; score: number; prev: number }
  'design:saved': { id: string; created: boolean }
  unlock: { what: string }
  'blueprint:change': void
}

export type Cost = Record<string, Decimal>
export interface CurveScoreRequest { id: string; key: string }
export interface CurveScoreResult extends CurveScoreRequest { q: number; quality?: NonNullable<SigilAnalysis['curveQuality']> }
export interface CurveProofCacheEntry extends CurveScoreResult {
  context: string; doc: SigilDoc; references: ProductionCacheEntry['references']
  quality: NonNullable<SigilAnalysis['curveQuality']>
}
export interface PreparedDesignImport {
  context: string; economy: string; research: string; version: string; nextId: number
  analyses: { source: number; analysis: SigilAnalysis }[]
  curves: CurveScoreResult[]
}
export interface ProductionCacheEntry {
  id: string; key: string; doc: SigilDoc; references: Record<string, SigilDoc | undefined>; shape: ProductionShape
}
export interface GeometryCacheEntry {
  id: string; key: string; doc: SigilDoc; references: Record<string, SigilDoc | undefined>; analysis: SigilAnalysis; recognized: boolean
}
export interface ProcessingCacheEntry extends ProcessingSummary {
  id: string; key: string; recipe: InkId; doc: SigilDoc; references: Record<string, SigilDoc | undefined>
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))

export class Game {
  state: GameState
  readonly bus = new EventBus<GameEvents>()
  private _stats?: StatSheet
  private _ctx?: AnalyzeContext
  private _ctxKey = ''
  private _ley?: LeyAnalysis
  private _flow?: FlowSolution
  private _unit?: { of: StatSheet; unit: Decimal; aetherUnit: Decimal; inv: number }
  private _prod?: { of: FlowSolution; d: Record<string, Decimal> }
  private cache = new Map<string, { key: string; a: SigilAnalysis; weight: number; recognized: boolean }>()
  private cacheWeight = 0
  private processingShapes = new Map<string, { key: string; value: ProcessingSummary }>()
  private draftPreview?: { doc: string; id?: string; context: string; version: string; analysis: SigilAnalysis }
  private automating = false
  private recoveryForecasts = new Map<ResetLayer, { stats: StatSheet; flow: FlowSolution; key: string; seconds: number; missing?: string[] }>()
  private investmentForecasts = new Map<string, { flow: FlowSolution; rates: Record<string, Decimal> }>()
  private supplyForecasts = new Map<string, { stats: StatSheet; designs: string; rates: Record<string, Decimal> }>()
  private supplyPlanForecasts = new WeakMap<SupplyPlan, { stats: StatSheet; designs: string; rates: Record<string, Decimal> }>()
  private supplyValidity = new WeakMap<SupplyPlan, { stats: StatSheet; designs: string; valid: boolean }>()
  private designKeyCache?: { library: GameState['designs']; order: string[]; length: number; value: string }
  private readonly speedrunRecorder = new SpeedrunRecorder(() => this.state)

  recordAction(type: SpeedrunActionType, data: Record<string, unknown> = {}): void { this.speedrunRecorder.record(type, data) }
  actionBatch<T>(fn: () => T, source?: SpeedrunSource): T { return this.speedrunRecorder.batch(fn, source) }

  private dropAnalysis(id: string): void {
    const old = this.cache.get(id)
    if (old) this.cacheWeight -= old.weight
    this.cache.delete(id)
  }

  private keepAnalysis(designId: string, key: string, a: SigilAnalysis, recognized = true): void {
    this.dropAnalysis(designId)
    const weight = a.features.points.length + a.features.shapes.reduce((n, s) => n + 8 + s.geom.curves.length + s.geom.vertices.length, 0)
      +(a.spatial?.paths.reduce((n,p)=>n+p.points.length*3+p.ids.length,0)??0)+(a.spatial?.cores.reduce((n,c)=>n+c.vertices.length*3,0)??0)
    this.cache.set(designId, { key, a, weight, recognized })
    this.cacheWeight += weight
    // Keep one large current design useful, but bound the library working set.
    while (this.cache.size > 1 && (this.cache.size > 64 || this.cacheWeight > 100_000)) this.dropAnalysis(this.cache.keys().next().value!)
  }

  /** Current semantic key without performing analysis. */
  savedAnalysisKey(id: string): string | undefined {
    const d = this.state.designs[id]
    return d ? `${d.rev}|${this.geometryContextKey()}|${this.referencedDesignKey(d.doc)}` : undefined
  }
  peekAnalysis(id: string): SigilAnalysis | undefined {
    if (!this.designReady(id)) return undefined
    const cached = this.cache.get(id)
    return cached?.recognized && cached.key === this.savedAnalysisKey(id) ? cached.a : undefined
  }
  /** A production result may only lack named recognition; callers can finish
   * that presentation in a worker without rebuilding the geometry. */
  peekGeometryAnalysis(id: string): SigilAnalysis | undefined {
    if (!this.designReady(id)) return undefined
    const cached = this.cache.get(id)
    return cached && cached.key === this.savedAnalysisKey(id) ? cached.a : undefined
  }
  /** Adopt an ordinary background preview only when it is the exact saved context / document. */
  rememberAnalysis(id: string, doc: SigilDoc, a: SigilAnalysis, context: AnalyzeContext, version: string, contextKey?: string): boolean {
    const d = this.state.designs[id]
    if (!d || (contextKey ? this.geometryContextKey() !== contextKey : this.ctx() !== context) || this.designsKey() !== version || !sameDoc(isSpatial(d.doc)?geometryDoc(d.doc):d.doc,isSpatial(doc)?geometryDoc(doc):doc)) return false
    const key = `${d.rev}|${this._ctxKey}|${this.referencedDesignKey(d.doc)}`
    a.features.ctx = this.analysisContext(doc, id)
    this.keepAnalysis(id, key, a)
    if (a.curveQuality) this.rememberCurveScore({ id, key: this.curveScoreKey(id),
      q: a.curveQuality.eligible ? a.curveQuality.contribution : 0, quality: a.curveQuality })
    return true
  }

  /** A single editor result, never a queue. Trial previews must not be registered here. */
  rememberDraftAnalysis(doc: SigilDoc, id: string | undefined, analysis: SigilAnalysis, context: string, version: string): boolean {
    if (this.geometryContextKey() !== context || this.designsKey() !== version) return false
    analysis.features.ctx = this.analysisContext(doc, id)
    this.draftPreview = { doc: JSON.stringify(isSpatial(doc)?geometryDoc(doc):doc), id, analysis, context, version }
    return true
  }
  draftAnalysis(doc: SigilDoc, id?: string): SigilAnalysis | undefined {
    const p = this.draftPreview
    return p && p.id === id && p.context === this.geometryContextKey() && p.version === this.designsKey()
      && p.doc === JSON.stringify(isSpatial(doc)?geometryDoc(doc):doc) ? p.analysis : undefined
  }

  constructor(state?: GameState) {
    this.state = state ?? newState()
    this.state.dimensionProgress ??= newDimensionProgress()
    this.state.spatialWorld ??= emptyWorldLayout()
    if(needsGraduationMigration(this.state))this.state=deserialize(JSON.stringify(retirePostInfinity(this.state)))
    retireInfinityState(this.state)
    let source = false
    this.state.blueprint.nodes = this.state.blueprint.nodes.filter(n => n.type !== 'ink-source' || inInkWorld(this) && !source && (source = true))
    normalizeMergerInputs(this.state.blueprint)
    this.holdUnsolvedCards()
    this.state.starCosts ??= {}
    this.state.starHistory = [...new Set([...this.state.starHistory, ...this.state.stars])]
    migratePaintStars(this.state)
    // Old saves may still track a finished, disabled or removed target.
    const pin = this.state.pin
    const def = pin ? R.research.get(pin) : undefined
    if (pin && (isRetiredInfinityResearch(pin) || def && (def.retired || def.disabled || this.researchLevel(pin) >= (def.levels ?? 1)))) this.state.pin = undefined
    const target = R.research.get(this.state.automation.target)
    if (target?.retired || target?.disabled || isRetiredInfinityResearch(this.state.automation.target)) this.state.automation.target = ''
    this.state.automation.queue = this.state.automation.queue.filter(goal => goal.kind !== 'research' ||
      !isRetiredInfinityResearch(goal.id) && !R.research.get(goal.id)?.disabled && !R.research.get(goal.id)?.retired)
    this.restoreSeals()
    this.rememberPrecision()
    for (const type of ['reforge', 'ascend', 'unity'] as const) this.bus.on(type, e => this.recordAction(type, { gain: e.gain.toString() }))
    this.bus.on('ward:advance', e => this.recordAction('ward', e))
    this.bus.on('ley:named', e => this.actionBatch(() => this.recordAction('discovery', { ley: [e.id] }), 'system'))
    this.bus.on('ending', () => {
      const run = this.state.speedrun
      if (run && run.finishedAt === undefined) { run.finishedAt = run.elapsed; this.recordAction('ending') }
    })
  }

  /**
   * Saves from before D-129 lost unspent seals on every ascension. Seals are only ever spent on
   * rewrite upgrades, so the rightful balance is lifetime seals minus those purchases. Runs once.
   */
  private restoreSeals(): void {
    const s = this.state
    if (s.flags['fix.seals'] || !s.life.sealTotal?.gt(0)) { s.flags['fix.seals'] = 1; return }
    let spent = new Decimal(0)
    for (const u of R.upgrades.all()) {
      if (u.currency !== 'seal') continue
      const L = s.upgrades[u.id] ?? 0
      for (let l = 0; l < L; l++) spent = spent.add(this.upgradeCost(u.id, l))
    }
    const due = s.life.sealTotal.sub(spent).floor()
    if (due.gt(s.res.seal ?? 0)) s.res.seal = due
    s.flags['fix.seals'] = 1
  }

  // ── Stats & context ─────────────────────────────────────────
  /** Content hooks contributing state-derived modifiers (e.g. crown resonance). */
  static modHooks: ((g: Game) => Modifier[])[] = []
  /** Content-configured budget for useful auxiliary automatic unity investment. */
  static unityCrownBudgetShare = 0

  modifiers(): Modifier[] {
    const s = this.state
    const mods: Modifier[] = []
    for (const u of R.upgrades.all()) {
      const L = s.upgrades[u.id] ?? 0
      if (L > 0) mods.push(...u.mods(L))
    }
    for (const id of s.research) {
      const r = R.research.get(id)
      if (!r || r.disabled) continue
      mods.push(...(r.mods ?? []))
      if (r.modsAt) mods.push(...r.modsAt(this.researchLevel(id)))
    }
    for (const id of s.stars) mods.push(...(R.stars.get(id)?.mods ?? []))
    for (const id of Object.keys(s.named)) mods.push(...(R.named.get(id)?.bonus ?? []))
    for (const t of R.trials.all()) {
      if (t.requiresFlag && !s.flags[t.requiresFlag]) continue
      const v = this.trialReward(t.id)
      if (v > 1) mods.push({ stat: t.reward.stat, op: 'mul', value: v, source: t.id })
    }
    for (const h of Game.modHooks) mods.push(...h(this))
    return mods
  }

  get stats(): StatSheet {
    if (!this._stats) this._stats = new StatSheet(new Map(R.stats.all().map(d => [d.id, d])), this.modifiers())
    return this._stats
  }

  /** Analysis context derived from the current stats and rule states. */
  ctx(): AnalyzeContext {
    if (!this._ctx) {
      const st = this.stats
      const mods = st.modifiers()
      const rules = { ...this.state.rules }
      const paidResearch = [...new Set([...this.state.research, ...this.state.researchHistory])].filter(id => discoverableResearch(id)).sort()
      const paid = new Set(paidResearch)
      // Rule tuning: value = (base + Σadd) × Πmul, keyed by `tune.<key>`.
      const tunes = new Map<string, number>()
      const tuneAdds = new Map<string, number>()
      for (const m of mods) {
        if (!m.stat.startsWith('tune.')) continue
        const k = m.stat.slice(5)
        if (m.op === 'mul') tunes.set(k, (tunes.get(k) ?? 1) * modValue(m).toNumber())
        else if (m.op === 'add') tuneAdds.set(k, (tuneAdds.get(k) ?? 0) + modValue(m).toNumber())
      }
      this._ctx = {
        capacity: Math.max(st.get('capacity'), this.state.inkWorld?.usage.capacity ?? 0),
        precision: this.precision(),
        symCap: Math.max(st.get('symCap'), this.state.inkWorld?.usage.symCap ?? 0),
        junctionCap: Math.max(st.get('junctionCap'), this.state.inkWorld?.usage.junctionCap ?? 0),
        wardTier: Math.max(this.state.ward, this.state.inkWorld?.usage.ward ?? 1),
        ink: inkContext(this),
        paint: paintContext(this.state),
        spatialCoating: paintContext(this.state,3),
        paintDocument:did=>this.state.designs[`d${did}`]?.doc,
        paintNodeDocument:node=>{const id=this.state.blueprint.nodes.find(n=>n.id===node)?.design;return id?this.state.designs[id]?.doc:undefined},
        paintDepth:this.economicSubDepth(),
        elementIncome:Object.fromEntries(ELEMENTS.map(e=>[e,st.getD(`${e}.mul`).toString()])),
        planarEconomy:did=>{const d=this.state.designs[`d${did}`];return d&&!isSpatial(d.doc)?this.economicForDesign(d.id)?.output:undefined},
        planarDetails:(did,budget)=>{const d=this.state.designs[`d${did}`];if(!d||isSpatial(d.doc))return undefined
          const engine=this.economicEngine();return (budget?engine.evaluateInPaintBudget(d.id,budget.dilution,budget.used,budget.inherited,budget.spatial):engine.evaluateUnpainted(d.id))?.economy},
        planarSource:(did,source,budget)=>this.economicEngine().sourceValue(`d${did}`,source,budget),
        dimension: {...capabilitiesFromResearch(this.state.research),capacity:st.get('dimension.capacity'),depth:st.get('dimension.depth')},
        ruleState: id => rules[id] ?? 'unknown',
        researchPending: id => !paid.has(id),
        sub: this.subResolver(1, []),
        subIdentity: did => this.geometryEngine().evaluate(`d${did}`, undefined, this.economicSubDepth() - 1)?.identity ?? `missing:${did}`,
        subSymmetry: did => this.geometryEngine().evaluate(`d${did}`, undefined, this.economicSubDepth() - 1)?.analysis.features.geometry?.order ?? 1,
        tune: (k, f) => (f + (tuneAdds.get(k) ?? 0)) * (tunes.get(k) ?? 1),
      }
      const slots = st.get('ins.slots')
      if (slots > 0) {
        this._ctx.ins = { slots, cap: st.get('ins.cap'), a: st.get('ins.a'), p: st.get('ins.p'), capRatio: st.get('ins.capRatio') }
      }
      // Versioned physical proofs also invalidate persisted incomplete previews.
      this._ctxKey = JSON.stringify([13, this._ctx.ink?.geometry, this._ctx.ins, this._ctx.capacity, this._ctx.precision, this._ctx.symCap, this._ctx.junctionCap, this._ctx.wardTier, this.economicSubDepth(), st.get('sub.cycles'), Object.fromEntries(Object.entries(rules).filter(([id])=>!id.startsWith('paint.'))), paidResearch.filter(id=>!id.startsWith('r.coating.')), [...tunes].sort(), [...tuneAdds].sort(),this._ctx.dimension])
    }
    return this._ctx
  }

  /** Exact semantic geometry key, shared by independent search and cached checks. */
  geometryContextKey(): string { this.ctx(); return this._ctxKey }

  invalidate(what: 'stats' | 'flow' = 'stats'): void {
    this.designKeyCache = undefined
    if (what === 'stats') {
      this._stats = undefined; this._ctx = undefined
    }
    this._flow = undefined
    this._ley = undefined
    if (what === 'stats') this.rememberPrecision()
    this.bus.emit('change', undefined)
  }

  /** Reference closure is already cached per library revision; no geometry is expanded. */
  designReady(id: string): boolean {
    const d = this.state.designs[id]
    return !!d && !d.unresolved && !this.referencedDesignKey(d.doc).includes(':unsolved')
  }
  private holdUnsolvedCards(): void {
    for (const n of this.state.blueprint.nodes) if (n.type === 'sigil' && n.design && !this.designReady(n.design))
      n.cfg = { ...n.cfg, resumeAfterSolve: n.cfg?.disabled!==1&&n.cfg?.solveHeld!==1?1:n.cfg?.resumeAfterSolve??0, disabled: 1, solveHeld: 1 }
  }

  resumeSolvedInstances(): void {
    for(const n of this.state.blueprint.nodes)if(n.type==='sigil'&&n.design&&n.cfg?.resumeAfterSolve===1&&this.designReady(n.design)&&this.designToolsAvailable(this.state.designs[n.design].doc)){
      if(this.setGeneratorEnabled(n.id,true))delete n.cfg!.resumeAfterSolve
    }
  }
  /** Analysis uses the same finite reference policy as economic settlement. */
  analyzeDoc(doc: SigilDoc, selfId?: string): SigilAnalysis {
    const preview = this.draftAnalysis(doc, selfId)
    if (preview) return preview
    const a = this.geometryAnalysis(doc, selfId)
    a.named = recognizeNamed(a.features)
    return a
  }
  private geometrySigils?: { key: string; engine: ReferenceGeometry }
  private geometryEngine(): ReferenceGeometry {
    const key = this.geometryContextKey()
    if (this.geometrySigils?.key !== key) this.geometrySigils = { key,
      engine: new ReferenceGeometry(this.state.designs, this.ctx(), this.economicSubDepth(), this.stats.get('sub.cycles') >= 1) }
    else this.geometrySigils.engine.updateDocuments(this.state.designs)
    return this.geometrySigils.engine
  }
  /** Restore worker callbacks against the edited body, including feedback edges. */
  analysisContext(doc: SigilDoc, selfId = 'd-1'): AnalyzeContext {
    return this.geometryEngine().context(this.ctx(), doc, selfId)
  }
  private spatialGeometryOwner?:GameState
  private spatialGeometry=new Map<string,SigilAnalysis>()
  private geometrySignatures=new WeakMap<SigilDoc,string>()
  private spatialGeometrySignature(doc:SigilDoc):string {
    let key=this.geometrySignatures.get(doc)
    if(key===undefined){key=JSON.stringify(geometryDoc(doc));this.geometrySignatures.set(doc,key)}
    return key
  }
  private geometryAnalysis(doc: SigilDoc, selfId = 'd-1'): SigilAnalysis {
    if (isSpatial(doc)) {
      if(this.spatialGeometryOwner!==this.state){this.spatialGeometry.clear();this.spatialGeometryOwner=this.state}
      const ctx=this.ctx(),references=this.cacheReferences(doc)
      const signature=this.geometryContextKey()+'|'+JSON.stringify(ctx.elementIncome)+'|'+this.spatialGeometrySignature(doc)+'|'+JSON.stringify(Object.entries(references).map(([id,body])=>[id,body?this.spatialGeometrySignature(body):null,this.designReady(id)]))
      const old=this.spatialGeometry.get(signature)
      if(old){this.spatialGeometry.delete(signature);this.spatialGeometry.set(signature,old);return {...old,features:{...old.features,ctx}}}
      const result=analyzeSpatial(doc,ctx,{
      owner:this.state,
      document:did=>this.state.designs[`d${did}`]?.doc,
      planar:did=>{const d=this.state.designs[`d${did}`];return d&&!isSpatial(d.doc)?this.analysisFor(d.id):undefined},
      ready:did=>this.designReady(`d${did}`),planarDepth:this.economicSubDepth(),
      planarKey:did=>this.savedAnalysisKey(`d${did}`)??'missing',
      key:`${this.geometryContextKey()}|${this.referencedDesignKey(doc)}`,
      })
      if(signature.length<=1048576){this.spatialGeometry.set(signature,result);while(this.spatialGeometry.size>4)this.spatialGeometry.delete(this.spatialGeometry.keys().next().value!)}
      return result
    }
    return doc.shapes.some(s => s.prim === 'sub')
      ? this.geometryEngine().evaluate(selfId, doc)!.analysis
      : analyze(doc, this.ctx(), { namedFilter: () => false })
  }
  /** Revision signature of every design (embedded designs change their parents). */
  designsKey(): string {
    const { designs: library, designOrder: order } = this.state, cached = this.designKeyCache
    if (cached?.library === library && cached.order === order && cached.length === order.length) return cached.value
    const value = order.map(id => `${id}:${library[id]?.rev ?? 0}${library[id]?.unresolved ? ":unsolved" : ""}`).join(',')
    this.designKeyCache = { library, order, length: order.length, value }
    return value
  }
  private trialSubMemo = new Map<string, SubInfo | null>()
  private trialSubMemoBytes = 0

  private keepSubInfo(memo: Map<string, SubInfo | null>, key: string, info: SubInfo | null): void {
    if (memo.has(key)) this.trialSubMemoBytes -= key.length * 2 + subInfoBytes(memo.get(key)!)
    memo.set(key, info); this.trialSubMemoBytes += key.length * 2 + subInfoBytes(info)
    while (memo.size > 1 && (memo.size > 1024 || this.trialSubMemoBytes > 32 * 1024 * 1024)) {
      const first = memo.keys().next().value!
      this.trialSubMemoBytes -= first.length * 2 + subInfoBytes(memo.get(first)!)
      memo.delete(first)
    }
  }

  /** Only ancestors actually reachable from this body can affect truncation.
   * Includes the edited root when a draft introduces a prospective cycle. */
  private blockedSubAncestors(references: string, stack: string[]): string {
    const reachable = new Set(references.split(',').map(ref => ref.slice(0, ref.indexOf(':'))))
    return stack.filter(id => reachable.has(id)).join(',')
  }
  /** Carry only verified bodies between background snapshots. A replacement
   * save can have the same revisions but different document contents. */
  reuseAnalysisCaches(previous: Game): void {
    if (previous === this) return
    const checked = new Map<string, boolean>()
    const unchanged = (id: string): boolean => {
      if (checked.has(id)) return checked.get(id)!
      const d = this.state.designs[id], old = previous.state.designs[id]
      let valid = !!d && !!old && d.rev === old.rev && sameDoc(d.doc, old.doc)
      if (valid) {
        const refs = this.referencedDesignKey(d.doc)
        valid = refs === previous.referencedDesignKey(old.doc) && refs.split(',').filter(Boolean).every(ref => {
          const childId = ref.slice(0, ref.indexOf(':')), child = this.state.designs[childId], before = previous.state.designs[childId]
          return child && before ? child.rev === before.rev && sameDoc(child.doc, before.doc) : !child && !before
        })
      }
      checked.set(id, valid); return valid
    }
    if (this.geometryContextKey() === previous.geometryContextKey()) {
      if (previous.geometrySigils?.key === this._ctxKey) this.geometryEngine().reuse(previous.geometrySigils.engine)
      for (const [id, row] of previous.cache) if (unchanged(id) && row.key === this.savedAnalysisKey(id)) {
        const a = { ...row.a, features: { ...row.a.features, ctx: this.analysisContext(this.state.designs[id].doc, id) } }
        this.keepAnalysis(id, row.key, a, row.recognized)
      }
    }
    for (const row of previous.curveScoreSnapshot()) if (unchanged(row.id)) this.rememberCurveScore(row)
    for (const row of previous.processingCacheEntries()) if (unchanged(row.id)) this.rememberProcessingCache(row)
    for (const [key, info] of previous.trialSubMemo) if (unchanged(JSON.parse(key)[3])) this.keepSubInfo(this.trialSubMemo, key, info)
    if (previous.economicSigils?.key === this.economicContextKey() && previous.economicSigils.key === previous.economicContextKey()) {
      this.economicSigils = { ...previous.economicSigils, state: this.state, designs: this.state.designs }
      this.economicSigils.engine.updateDocuments(this.state.designs)
    }
  }
  private identityKey = ''
  private identityIndex?: ReturnType<typeof designIdentities>
  private subIdentity(did: number): string {
    const key = this.designsKey()
    if (!this.identityIndex || key !== this.identityKey) {
      this.identityIndex = designIdentities(this.state.designs)
      this.identityKey = key
    }
    return this.identityIndex.identity(did)
  }
  private subIdentityRotationOrder(did: number): number {
    this.subIdentity(did)
    return this.identityIndex!.rotationOrder(did)
  }
  /** Resolves embedded designs at `depth` (1 = directly inside the analysed design). */
  subResolver(depth: number, stack: string[]): (did: number) => SubInfo | null {
    return did => {
      if (!this.designReady(`d${did}`)) return null
      const body = this.geometryEngine().evaluate(`d${did}`, undefined, this.economicSubDepth() - depth, stack)
      return body ? subInfoFromAnalysis(body.analysis) : null
    }
  }

  analysisFor(designId: string): SigilAnalysis | undefined {
    const d = this.state.designs[designId]
    if (!d || !this.designReady(designId)) return undefined
    this.ctx()
    const key = `${d.rev}|${this._ctxKey}|${this.referencedDesignKey(d.doc)}`
    const hit = this.cache.get(designId)
    if (hit && hit.key === key) {
      if (!hit.recognized) { hit.a.named = recognizeNamed(hit.a.features); hit.recognized = true }
      this.cache.delete(designId); this.cache.set(designId, hit)
      return hit.a
    }
    const a = this.geometryAnalysis(d.doc, designId)
    a.named = recognizeNamed(a.features)
    this.keepAnalysis(designId, key, a)
    return a
  }

  /** Read-only delivery inputs for search. Named-pattern recognition happens
   * after production is settled; discovery and work checks use full analysis. */
  private productionShapes = new Map<string, { key: string; shape: NonNullable<ReturnType<Game['productionShape']>>; bytes: number }>()
  private productionShapeBytes = 0
  private economicSigils?: { key: string; engine: EconomicSigils; state: GameState; designs: GameState['designs'] }
  economicSubDepth(): number { return Math.max(this.state.flags['legacy.subDepth'] ?? 1, this.stats.get('sub.economicDepth'), this.state.inkWorld?.usage.subDepth ?? 0) }
  subTransfer() {
    const modes = ['source', 'structure', 'field', 'inscription', 'legacy'] as const
    return { reference: this.stats.get('sub.reference'), power: this.stats.get('sub.full') >= 1 ? 1 : this.stats.get('sub.power'),
      coupling: modes[Math.min(4, Math.max(0, Math.floor(this.stats.get('sub.coupling'))))] }
  }
  economicContextKey(): string { const t = this.subTransfer(); return `coating:10:${JSON.stringify(this.ctx().paint)}|spatial-coating:${JSON.stringify(this.ctx().spatialCoating)}|spatial-growth:1|spatial-income:${JSON.stringify(this.ctx().elementIncome)}|ink:5|processing:4|${JSON.stringify(inkContext(this))}|regions:2|core-overlap:3|sub-area-load:1|${this.geometryContextKey()}|${this.economicSubDepth()}|${this.stats.get('sub.cycles')}|${t.reference}|${t.power}|${t.coupling}` }
  private productionKey(id: string): string { return `${this.savedAnalysisKey(id)}|${this.hasResearch('r.sub')}|${this.economicContextKey()}` }
  private cacheReferences(doc:SigilDoc):Record<string,SigilDoc|undefined> {
    return Object.fromEntries(this.referencedDesignKey(doc).split(',').filter(Boolean).map(ref=>{
      const id=ref.slice(0,ref.indexOf(':'));return [id,this.state.designs[id]?.doc]
    }))
  }
  private cacheBodyMatches(row:Pick<ProductionCacheEntry,'id'|'doc'|'references'>):boolean {
    const d=this.state.designs[row.id]
    if(!d||!sameDoc(d.doc,row.doc))return false
    const refs=this.cacheReferences(d.doc),ids=Object.keys(refs)
    return ids.length===Object.keys(row.references).length && ids.every(id=>
      id in row.references && (refs[id]&&row.references[id]?sameDoc(refs[id]!,row.references[id]!):refs[id]===row.references[id]))
  }
  /** Scalar delivery caches can cross the startup worker boundary without solving again. */
  productionCacheEntries(): ProductionCacheEntry[] {
    return [...this.productionShapes].flatMap(([id, row]) => row.key === this.productionKey(id) && this.state.designs[id]
      ? [{ id, key: row.key, doc: this.state.designs[id].doc, references:this.cacheReferences(this.state.designs[id].doc), shape: row.shape }] : [])
  }
  /** Read completed delivery only; presentation must never trigger a new solve. */
  peekProductionShape(id: string): ProductionShape | undefined {
    if (!this.designReady(id)) return undefined
    const cached = this.productionShapes.get(id)
    return cached?.key === this.productionKey(id) ? cached.shape : undefined
  }
  geometryCacheEntries(): GeometryCacheEntry[] {
    return [...this.cache].flatMap(([id, row]) => row.key === this.savedAnalysisKey(id) && this.state.designs[id]
      ? [{ id, key: row.key, doc: this.state.designs[id].doc, references:this.cacheReferences(this.state.designs[id].doc), analysis: row.a, recognized: row.recognized }] : [])
  }
  rememberProductionCache(row: ProductionCacheEntry): boolean {
    if (row.key !== this.productionKey(row.id) || !this.cacheBodyMatches(row)) return false
    this.keepProductionShape(row.id, row.key, row.shape)
    return true
  }
  rememberGeometryCache(row: GeometryCacheEntry): boolean {
    const d = this.state.designs[row.id]
    if (!d || row.key !== this.savedAnalysisKey(row.id) || !this.cacheBodyMatches(row)) return false
    row.analysis.features.ctx = this.analysisContext(d.doc, row.id)
    this.keepAnalysis(row.id, row.key, row.analysis, row.recognized)
    return true
  }
  private processingKey(id: string, recipe: InkId): string {
    return `${this.savedAnalysisKey(id)}|${this.economicContextKey()}|${recipe}`
  }
  private keepProcessingShape(id: string, recipe: InkId, key: string, value: ProcessingSummary): void {
    const slot = `${id}:${recipe}`
    this.processingShapes.delete(slot); this.processingShapes.set(slot, { key, value })
    // Production retains scalars only; full ledgers belong to the studio preview.
    while (this.processingShapes.size > PROCESSING_CACHE_LIMIT) this.processingShapes.delete(this.processingShapes.keys().next().value!)
  }
  peekProcessingShape(id: string, recipe: InkId): ProcessingSummary | undefined {
    if (!this.designReady(id)) return undefined
    const row = this.processingShapes.get(`${id}:${recipe}`)
    return row?.key === this.processingKey(id, recipe) ? row.value : undefined
  }
  processingShape(id: string, recipe: InkId): ProcessingSummary | undefined {
    const saved = this.peekProcessingShape(id, recipe)
    if (saved) { this.keepProcessingShape(id, recipe, this.processingKey(id, recipe), saved); return saved }
    if (!this.designReady(id)) return undefined
    const analysis = analyzeProcessing(this.state.designs[id].doc, recipe, this.ctx())
    const value = { factor: analysis.factor, yield: analysis.yield, warning: analysis.warning }
    this.keepProcessingShape(id, recipe, this.processingKey(id, recipe), value)
    return value
  }
  processingCacheEntries(): ProcessingCacheEntry[] {
    return [...this.processingShapes.keys()].flatMap(slot => {
      const split = slot.lastIndexOf(':'), id = slot.slice(0, split), recipe = slot.slice(split + 1) as InkId
      const value = this.peekProcessingShape(id, recipe)
      return value ? [{ id, recipe, key: this.processingKey(id, recipe), doc: this.state.designs[id].doc,
        references: this.cacheReferences(this.state.designs[id].doc), ...value }] : []
    })
  }
  rememberProcessingCache(row: ProcessingCacheEntry): boolean {
    if (!INK_IDS.includes(row.recipe) || row.key !== this.processingKey(row.id, row.recipe) || !this.cacheBodyMatches(row)
      || !Number.isFinite(row.factor) || row.factor < 0 || !Number.isFinite(row.yield) || row.yield < 1) return false
    this.keepProcessingShape(row.id, row.recipe, row.key, { factor: row.factor, yield: row.yield, warning: row.warning })
    return true
  }
  private economicEngine(): EconomicSigils {
    const key = this.economicContextKey(), cached = this.economicSigils
    if (!cached || cached.key !== key || cached.state !== this.state || cached.designs !== this.state.designs) {
      this.economicSigils = { key, state: this.state, designs: this.state.designs,
        engine: new EconomicSigils(this.state.designs, this.ctx(), this.economicSubDepth(), this.stats.get('sub.cycles') >= 1, this.subTransfer()) }
    } else cached.engine.updateDocuments(this.state.designs)
    return this.economicSigils!.engine
  }
  economicForDesign(id: string) { return this.productionShape(id)?.economy }
  /** Read-only draft evaluation, also used by background UI workers. A draft
   * replaces its own saved body so finite feedback sees the actual edited root. */
  economicForDoc(doc: SigilDoc, selfId = 'd-1') {
    return this.inspectEconomicDoc(doc, selfId)?.economy
  }
  /** Read-only presentation summaries from the settled DAG; no new solve. */
  inspectEconomicDoc(doc: SigilDoc, selfId = 'd-1') {
    const saved = this.state.designs[selfId]
    if ((this.hasResearch('r.sub') || this.state.flags['tool.prim.sub']) && doc.shapes.some(s => !s.guide && s.prim === 'sub'))
      return this.economicEngine().inspect(selfId, saved && sameDoc(saved.doc, doc) ? undefined : doc)
    const a = saved && sameDoc(saved.doc, doc) ? this.peekGeometryAnalysis(selfId) ?? this.geometryAnalysis(doc, selfId) : this.geometryAnalysis(doc, selfId)
    const settled = settleEconomy(a, this.ctx(), undefined, true, undefined, doc)
    return { economy: settled.economy, inspection: inspectSubarray({ analysis: a, ...settled,
      step: { id: selfId, remaining: this.economicSubDepth(), source: doc }, children: new Map(), structure: true }, this.economicSubDepth(), false) }
  }
  productionShape(designId: string): ProductionShape | undefined {
    const d = this.state.designs[designId]
    if (!d || !this.designReady(designId)) return undefined
    if(this.state.flags['dimension.migrated']&&!this.designToolsAvailable(d.doc))return undefined
    const geometricKey = this.savedAnalysisKey(designId)!
    const active = (this.hasResearch('r.sub') || !!this.state.flags['tool.prim.sub']) && d.doc.shapes.some(s => !s.guide && s.prim === 'sub')
    const key = this.productionKey(designId), cached = this.productionShapes.get(designId)
    if (cached?.key === key) {
      this.productionShapes.delete(designId); this.productionShapes.set(designId, cached); return cached.shape
    }
    if (cached) { this.productionShapes.delete(designId); this.productionShapeBytes -= cached.bytes }
    const geometric = this.cache.get(designId)
    const a = geometric?.key === geometricKey ? geometric.a
      : this.geometryAnalysis(d.doc, designId)
    if (geometric?.key !== geometricKey) this.keepAnalysis(designId, geometricKey, a, false)
    const shape: ProductionShape = { kind: a.kind, output: { ...a.output }, geometricFour: a.geometricFour, m: a.m, T: a.T, quality: designP(a) }
    if (active) {
      const result = this.economicEngine().evaluate(designId)
      if (result) { shape.kind = result.analysis.kind; shape.m = result.analysis.m; shape.T = result.analysis.T; shape.economy = result.economy }
    } else shape.economy = settleEconomy(a, this.ctx(), undefined, true, undefined, d.doc).economy
    this.keepProductionShape(designId, key, shape)
    return shape
  }
  /** Caller has validated the saved body and both solver contexts. */
  rememberSolvedProduction(id: string, shape: ProductionShape): void { this.keepProductionShape(id, this.productionKey(id), shape) }
  private keepProductionShape(designId: string, key: string, shape: ProductionShape): void {
    const previous = this.productionShapes.get(designId)
    if (previous) { this.productionShapeBytes -= previous.bytes; this.productionShapes.delete(designId) }
    const bytes = key.length * 2 + 1024
    this.productionShapes.set(designId, { key, shape, bytes }); this.productionShapeBytes += bytes
    while (this.productionShapes.size > 1 && (this.productionShapes.size > 4096 || this.productionShapeBytes > 32 * 1024 * 1024)) {
      const oldest = this.productionShapes.keys().next().value!, row = this.productionShapes.get(oldest)!
      this.productionShapeBytes -= row.bytes; this.productionShapes.delete(oldest)
    }
  }

  // ── Unlocks ─────────────────────────────────────────────────
  hasResearch(id: string): boolean {
    return !R.research.get(id)?.disabled && this.state.research.includes(id)
  }

  /** Star-purchase compatibility receipts are not player-facing research entries. */
  researchCount(): number { return this.state.research.filter(id => !id.startsWith('r.coating.')).length }

  /** Ever researched, including entries cleared by ascension or unity. */
  hasResearched(id: string): boolean {
    return this.hasResearch(id) || this.state.researchHistory.includes(id)
  }

  /** Level of a research entry: 0 = untouched; one-shot research reads 1 once done. */
  researchLevel(id: string): number {
    if (!this.hasResearch(id)) return 0
    return this.state.researchLv[id] ?? 1
  }

  researchMaxed(id: string): boolean {
    const r = R.research.get(id)
    return !!r && this.researchLevel(id) >= (r.levels ?? 1)
  }

  researchLimit(id: string): number {
    const r = R.research.get(id)
    return r ? Math.max(this.researchLevel(id), Math.min(r.levels ?? 1, r.levelCap?.(this.state) ?? r.levels ?? 1)) : 0
  }

  /** Cost of the next level of a research entry. */
  researchCost(id: string): Record<string, Decimal> {
    return this.researchCostAt(id, this.researchLevel(id))
  }

  /** A drawing is remembered independently of activation and paid research. */
  researchDiscovered(id: string): boolean {
    return (!!discoverableResearch(id) || SPATIAL_EXPLORATIONS.some(e => 'research' in e && 'r.dimension.' + e.research === id)) && (this.state.researchDiscoveries ?? []).includes(id)
  }

  researchDiscount(id: string): number {
    return this.researchDiscovered(id) && !this.hasResearched(id) ? .5 : 1
  }

  researchDiscoveryRules(id: string): string[] {
    return this.researchDiscovered(id) ? researchDiscoveryRuleIds(id).filter(rule => (this.state.rules[rule] ?? 'unknown') !== 'unknown') : []
  }

  private researchCostAt(id: string, level: number): Record<string, Decimal> {
    const r = R.research.must(id)
    const f = Decimal.pow(r.growth ?? 1, level)
    const out: Record<string, Decimal> = {}
    if (r.costAt) {
      for (const [k, v] of Object.entries(r.costAt(level))) out[k] = new Decimal(v)
    } else for (const [k, v] of Object.entries(r.cost)) out[k] = r.costCurves?.[k]
      ? curveCost(r.costCurves[k], level) : f.mul(v).floor()
    if (level === 0 && this.researchDiscount(id) < 1)
      for (const key of Object.keys(out)) out[key] = out[key].mul(.5)
    return out
  }

  /** Affordable internal grades of one chosen research direction, with the
   * complete multi-currency bill. This never selects another direction. */
  researchBulk(id: string, n = Infinity): { levels: number; cost: Record<string, Decimal> } {
    const cost: Record<string, Decimal> = {}
    if (!this.researchReady(id) || Number.isNaN(n) || n <= 0) return { levels: 0, cost }
    const start = this.researchLevel(id), remaining = this.researchLimit(id) - start
    let levels = 0
    for (; levels < Math.min(remaining, Math.floor(n)); levels++) {
      const next = { ...cost }
      for (const [currency, value] of Object.entries(this.researchCostAt(id, start + levels)))
        next[currency] = (next[currency] ?? new Decimal(0)).add(value)
      if (!this.canAfford(next)) break
      Object.assign(cost, next)
    }
    return { levels, cost }
  }

  hasTechnique(id: string): boolean {
    return this.state.techniques.includes(id)
  }

  isUnlocked(kind: 'prim' | 'construct' | 'node' | 'tool', id: string): boolean {
    if (kind === 'tool' && id === 'paint') return !!paintContext(this.state)
    // Ordinary campaign tool receipts remain valid; retired-stage migration clears them.
    if (this.state.flags[`tool.${kind}.${id}`] && (kind === 'prim' ? R.primitives.has(id) :
      kind === 'construct' ? R.constructs.has(id) : kind === 'tool' && R.research.all().some(r => !r.disabled && r.unlocks.tools?.includes(id)))) return true
    if (kind === 'prim') { const u = R.primitives.get(id)?.unlock; return u === null || (!!u && this.hasResearch(u)) }
    if (kind === 'construct') { const u = R.constructs.get(id)?.unlock; return u === null || (!!u && (this.hasResearch(u) || this.hasTechnique(u))) }
    if (kind === 'node') {
      if (id === 'fusion3') return this.hasResearch('r.dimension.ternaryDirect') || this.hasResearch('r.dimension.ternaryMixed')
      const u = R.nodes.get(id)?.unlock
      if (u === null) return true
      if (!u) return false
      return u.startsWith('r.') ? this.hasResearch(u) : !!this.state.flags[u]
    }
    return R.research.all().some(r => r.unlocks.tools?.includes(id) && this.hasResearch(r.id))
      || R.techniques.all().some(t => t.grants.tools?.includes(id) && this.hasTechnique(t.id))
  }

  hasGrant(grant: string): boolean {
    if (Game.grantChecks.some(check => check(this, grant))) return true
    if (grant === 'familiar.forge') return this.state.life.ascensions > 0
    if (grant === 'familiar.chart') return this.state.life.unities > 0
    if (grant === 'familiar.ascend') return this.state.life.unities > 0
    if (grant === 'familiar.unity') return !!this.state.flags['legacy.familiar.unity']
    return [...this.state.stars, ...this.state.starHistory].some(s => R.stars.get(s)?.grants?.includes(grant))
  }

  // ── Drafting aids ───────────────────────────────────────────
  /** Angle-snap division sets currently available in the studio. */
  snapSets(): SnapSetDef[] {
    return R.snapSets.all().filter(x => !x.unlock || this.hasResearch(x.unlock.research) || this.state.flags[`tool.snap.${x.id}`])
  }

  // ── Codex news ──────────────────────────────────────────────
  /** Keys of codex entries currently on offer, grouped by codex tab. */
  codexEntries(): { research: string[]; rules: string[]; techniques: string[]; named: string[] } {
    return {
      research: R.research.all().filter(r => this.researchReady(r.id) && this.researchLevel(r.id) === 0).map(r => `r:${r.id}`),
      rules: R.rules.all().filter(r => r.discovery === 'explore' && this.state.rules[r.id] === 'mastered').map(r => `rule:${r.id}`),
      techniques: this.state.techniques.map(id => `tech:${id}`),
      named: [...this.namedDiscoveryIds().map(id => `named:${id}`), ...this.namedDiscoveryIds(true).map(id => `ley:${id}`)],
    }
  }

  /** Entries the player has yet to look at; `tab` narrows the result to one codex tab. */
  codexNews(tab?: 'research' | 'rules' | 'techniques' | 'named'): string[] {
    const e = this.codexEntries()
    const seen = new Set(this.state.seen)
    const keys = tab ? e[tab] : [...e.research, ...e.rules, ...e.techniques, ...e.named]
    return keys.filter(k => !seen.has(k))
  }

  markSeen(keys: string[]): void {
    const seen = new Set(this.state.seen)
    const add = keys.filter(k => !seen.has(k))
    if (!add.length) return
    this.state.seen.push(...add)
    this.bus.emit('change', undefined)
  }

  // ── Flow ────────────────────────────────────────────────────
  /**
   * Ordinary flow uses output.mul × the largest element multiplier as its unit.
   * Multiple exponent layers use raw Decimal channels to preserve smaller resources.
   */
  flowUnit(): { unit: Decimal; aetherUnit: Decimal; inv: number } {
    const st = this.stats
    if (this._unit?.of !== st) {
      let el = new Decimal(1)
      for (const e of ELEMENTS) if (e !== 'aether') el = Decimal.max(el, st.getD(`${e}.mul`))
      const ordinaryScale = Decimal.max(1, st.getD('output.mul')).mul(el)
      const etherScale = Decimal.max(1, st.getD('aether.mul'))
      // At multiple exponent layers, division and later cancellation cannot
      // retain small channel coefficients. Deliver raw Decimal channels instead.
      const unit = ordinaryScale.layer >= 2 ? new Decimal(1) : ordinaryScale
      const aetherUnit = etherScale.layer >= 2 ? new Decimal(1) : etherScale
      this._unit = { of: st, unit, aetherUnit, inv: new Decimal(1).div(unit).toNumber() }
    }
    return this._unit
  }
  /** Converts a node-level quantity of `res` (flow units) into the real per-second amount. */
  produceUnit(res: string): Decimal {
    if (res.startsWith('ink.')) return new Decimal(1)
    if (res === 'aether') return this.flowUnit().aetherUnit
    if (res === 'insight.aether') return this.flowUnit().aetherUnit.mul(this.stats.getD('insight.mul'))
    const { unit } = this.flowUnit()
    if (res === 'mana') return unit.mul(this.stats.getD('condense.mul'))
    if (res === 'insight') return unit.mul(this.stats.getD('insight.mul'))
    return unit
  }
  /** Real total of a flow (element channels × unit + raw aether). */
  flowTotalD(f: Flow | undefined): Decimal {
    if (!f) return new Decimal(0)
    const el = ELEMENTS.reduce<FlowAmount>((a, e) => (e === 'aether' ? a : plus(a, f[e] ?? 0)), 0)
    return this.flowUnit().unit.mul(el).add(this.flowUnit().aetherUnit.mul(f.aether ?? 0))
  }
  /** Real value of a node-level flow-unit quantity (flow totals, amplifier T). */
  unitD(x: DecimalSource): Decimal {
    return this.flowUnit().unit.mul(x)
  }
  /** Production per second of every resource (exact). */
  productionFor(seconds = 1e-9, inspectIdle = false): InkProduction {
    const flow = this.flow
    if (this._prod?.of !== flow) {
      const d: Record<string, Decimal> = {}
      for (const [k, v] of Object.entries(flow.produce)) {
        const key = k === 'insight.aether' ? 'insight' : k
        d[key] = (d[key] ?? new Decimal(0)).add(new Decimal(v).gt(0) ? this.produceUnit(k).mul(v) : 0)
      }
      this._prod = { of: flow, d }
    }
    return planInkProduction(this, this._prod.d, seconds, inspectIdle)
  }

  get produce(): Record<string, Decimal> { return this.productionFor().rates }

  nodeEnv(node: BPNode, preparedWorld?: WorldAnalysis | null): NodeEnv {
    const u = this.flowUnit()
    const env: NodeEnv = { dimension: spatialCapabilities(this.ctx()), stats: this.stats, k: this.stats.get('k'), unit: u.unit, aetherUnit: u.aetherUnit, inv: u.inv }
    if (node.type === 'merger') env.routingElements = ELEMENTS.filter(e =>
      ['fire', 'earth', 'water', 'wind'].includes(e)
      || (EXTENDED_FUSED_ELEMENTS.includes(e as typeof EXTENDED_FUSED_ELEMENTS[number])?this.hasResearch('r.dimension.binary'):TERNARY_ELEMENTS.includes(e as typeof TERNARY_ELEMENTS[number])?this.hasResearch('r.dimension.ternary'):e === 'aether' ? this.state.ward >= 3 || this.hasResearch('r.pent') : this.state.ward >= 2 || this.hasResearch('r.fusion'))
      || this.state.blueprint.links.some(l => l.from === node.id && l.fromPort === e))
    if (node.type === 'sigil' && node.design && !this.state.spatialWorld.placements.some(p => p.node === node.id)) {
      if (!this.designReady(node.design)) { env.unresolved = true; return env }
      let a = this.productionShape(node.design)
      if (a && a.kind === 'amplifier' && !this.hasResearch('r.amplifier')) a = { ...a, m: 1, T: 0 }
      // «地镜»: amplifiers on the ley map take the node's multiplier on their gain.
      if (a && a.kind === 'amplifier' && this.leyOpen() && this.stats.get('ley.lens') >= 1) a = { ...a, m: a.m * (this.ley().mul[node.id] ?? 1) }
      env.analysis = a
      if (a?.kind === 'generator' && this.leyOpen()) env.ley = this.ley().mul[node.id] ?? 1
    }
    const world = this.state.spatialWorld, shared = () => preparedWorld === undefined ? this.worldAnalysis() : preparedWorld ?? undefined
    if (world.placements.some(p => p.node === node.id)) { env.analysis = shared()?.members.get(node.id); env.ley = 1 }
    if (node.type === 'world-source') env.analysis = node.id === world.hub ? shared()?.hub : undefined
    if (node.type === 'world-core') { const a = shared(); env.worldCore = { enabled: this.hasResearch('r.dimension.worldCore') && node.id === world.core && a?.complete === true, eta: a?.eta ?? 0 } }
    return env
  }

  activeSigilNodes(): Set<string> {
    const max = Math.floor(this.stats.get('slots'))
    const ids = this.state.blueprint.nodes.filter(n => this.nodeUsesSlot(n)).map(n => n.id)
    return new Set(ids.slice(0, max))
  }

  /** Display reads must never trigger graph or geometry solving. */
  peekFlow(): FlowSolution | undefined { return this._flow }

  get flow(): FlowSolution {
    if (!this._flow) {
      const active = this.activeSigilNodes(), world = this.worldAnalysis() ?? null
      const owned = new Set(this.state.spatialWorld.placements.filter(p => p.role === 'generator').map(p => p.node))
      this._flow = solveBlueprint(this.state.blueprint, {
        type: id => R.nodes.get(id),
        env: n => this.nodeEnv(n, world),
        active: n => !R.nodes.get(n.type)?.usesSlot || active.has(n.id),
        internalSource: n => world?.complete === true && (n.type === 'world-source' && n.id === this.state.spatialWorld.hub || n.type === 'sigil' && owned.has(n.id)),
      })
    }
    return this._flow
  }

  private worldMemo?: { owner: GameState; key: string; geometry: string; value: WorldAnalysis }
  private worldGeometryKey(): string {
    const w = this.state.spatialWorld, active = this.activeSigilNodes()
    return JSON.stringify([this.geometryContextKey(), this.stats.get('dimension.worldCapacity'), w.placements,
      w.placements.map(p => { const n = this.state.blueprint.nodes.find(n => n.id === p.node); return [p.node, n?.design, n?.cfg, n?.design && this.savedAnalysisKey(n.design), active.has(p.node)] })])
  }
  worldAnalysisKey():string { return this.worldGeometryKey()+'|'+this.economicContextKey() }
  peekWorldAnalysis(): WorldAnalysis | undefined { return this.worldMemo?.owner === this.state && this.worldMemo.key === this.worldAnalysisKey() ? this.worldMemo.value : undefined }
  adoptWorldAnalysis(value: WorldAnalysis): boolean {
    if (value.key !== this.worldAnalysisKey()) return false
    value.analysis.features.ctx=this.ctx()
    this.worldMemo = { owner: this.state, key: value.key, geometry: this.worldGeometryKey(), value }; return true
  }
  worldAnalysis(): WorldAnalysis | undefined {
    if (!this.hasResearch('r.dimension.entry') || !this.state.spatialWorld.placements.length) return undefined
    const key = this.worldAnalysisKey(),geometry=this.worldGeometryKey()
    if (this.worldMemo?.owner === this.state && this.worldMemo.key === key) return this.worldMemo.value
    const resolver = { owner: this.state, document: (did: number) => this.state.designs['d' + did]?.doc,
      planar: (did: number) => this.analysisFor('d' + did), ready: (did: number) => this.designReady('d' + did),
      planarKey: (did: number) => this.savedAnalysisKey('d' + did) ?? 'missing', planarDepth: this.economicSubDepth(), key: this.geometryContextKey() }
    const value = this.worldMemo?.owner===this.state&&this.worldMemo.geometry===geometry ? settleSpatialWorld(this.state.spatialWorld,this.worldMemo.value,this.ctx(),key) : analyzeSpatialWorld(this.state.spatialWorld, this.ctx(), {
      nodes: this.state.blueprint.nodes, active: this.activeSigilNodes(), document: id => this.state.designs[id]?.doc,
    }, resolver, this.stats.get('dimension.worldCapacity'), key)
    this.worldMemo = { owner: this.state, key, geometry, value }
    return value
  }
  replaceWorldLayout(next: SpatialWorldLayout): string | undefined {
    if (!this.hasResearch('r.dimension.entry')) return 'r.dimension.entry'
    if (next.placements.length > 32 || new Set(next.placements.map(p => p.node)).size !== next.placements.length) return 'spatial.issue.budget'
    for (const p of next.placements) {
      const n = this.state.blueprint.nodes.find(n => n.id === p.node), old = this.state.spatialWorld.placements.find(o => o.node === p.node)
      if (!n?.design || n.type !== 'sigil' || !isSpatial(this.state.designs[n.design]?.doc)) return 'spatial.issue.reference'
      if (JSON.stringify(old) === JSON.stringify(p)) continue
      const missing = worldPosePermission(p.pose, this.ctx())
      if (missing) return missing
      if (p.role === 'support' && !this.hasResearch('r.dimension.support')) return 'r.dimension.support'
      if (!this.designToolsAvailable(this.state.designs[n.design].doc)) return 'spatial.issue.permission'
    }
    if(JSON.stringify([next.placements,next.hub,next.core])===JSON.stringify([this.state.spatialWorld.placements,this.state.spatialWorld.hub,this.state.spatialWorld.core]))return
    this.state.spatialWorld = { ...next, revision: this.state.spatialWorld.revision + 1, run: { key: '', seconds: 0 } }
    this.invalidate('flow'); this.ensureWorldHub()
  }
  applyWorldPlan(index: number): string | undefined {
    const plan=this.state.worldPlans?.[index];if(!plan||plan.placements.length>32||new Set(plan.placements.map(p=>p.node)).size!==plan.placements.length)return 'world.package.invalid'
    if(!this.hasResearch('r.dimension.entry'))return 'r.dimension.entry'
    for(const n of plan.blueprint.nodes){const def=R.nodes.get(n.type);if(!def)return 'world.package.invalid';if(def.unlock&&!this.isUnlocked('node',n.type))return def.unlock}
    for(const p of plan.placements){const n=plan.blueprint.nodes.find(n=>n.id===p.node),doc=n?.design&&this.state.designs[n.design]?.doc
      if(!doc||!isSpatial(doc)||!this.designToolsAvailable(doc))return 'spatial.issue.permission'
      const missing=worldPosePermission(p.pose,this.ctx());if(missing)return missing
      if(p.role==='support'&&!this.hasResearch('r.dimension.support'))return 'r.dimension.support'
    }
    this.state.worldPlans=[...(this.state.worldPlans??[]),{name:'Previous layout',blueprint:clone(this.state.blueprint),placements:clone(this.state.spatialWorld.placements),hub:this.state.spatialWorld.hub,core:this.state.spatialWorld.core}]
    const ids=new Map(plan.blueprint.nodes.map(n=>[n.id,this.uid('n')]))
    this.setBlueprint({...clone(plan.blueprint),nodes:plan.blueprint.nodes.map(n=>({...clone(n),id:ids.get(n.id)!})),links:plan.blueprint.links.map(l=>({...l,id:this.uid('l'),from:ids.get(l.from)!,to:ids.get(l.to)!}))},false)
    return this.replaceWorldLayout({version:1,revision:0,placements:plan.placements.map(p=>({...clone(p),node:ids.get(p.node)!})),hub:plan.hub&&ids.get(plan.hub),core:plan.core&&ids.get(plan.core),run:{key:'',seconds:0}})
  }
  createSpatialPractice(name: string): string | undefined {
    if(!this.hasResearch('r.dimension.entry'))return
    const reusable=this.state.blueprint.nodes.find(n=>n.type==='sigil'&&n.design&&!this.state.spatialWorld.placements.some(p=>p.node===n.id)&&this.isGeneratorNode(n)&&this.generatorEnabled(n))
    if(!reusable&&this.slotsUsed()>=this.slotsMax())return
    const old=Object.values(this.state.designs).find(d=>!isSpatial(d.doc)&&d.doc.shapes.length<=12&&!d.doc.shapes.some(s=>s.prim==='sub')&&this.productionShape(d.id)?.kind==='generator')
    const original=old?.id??this.createDesign(name+' · source',{shapes:[{id:'s1',seq:1,prim:'tri',p:{cx:0,cy:0,R:.45,rot:0}}],nextSeq:2})
    let doc=addSpatial(emptySpatialDoc(),'planar',{did:Number(original.slice(1)),x:0,y:0,z:0,scale:.6,rx:0,ry:0,rz:0})
    doc=addSpatial(doc,'planar',{did:Number(original.slice(1)),x:0,y:0,z:0,scale:.4,rx:0,ry:0,rz:0})
    const id=this.createDesign(name,doc),node=reusable?.id??this.addNode('sigil',200,200,id)
    if(!node)return
    if(reusable){reusable.design=id;this.blueprintChanged()}
    const missing=this.deployWorldNode(node,{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:.5});return missing?undefined:id
  }
  /** Reuse an existing production instance and its wires; keep the original artwork. */
  wrapWorldNode(node: string, name: string): string | undefined {
    const n=this.state.blueprint.nodes.find(n=>n.id===node),original=n?.design && this.state.designs[n.design]
    if(!n || n.type!=='sigil' || !original || isSpatial(original.doc) || !this.hasResearch('r.dimension.entry')) return
    if(this.productionShape(original.id)?.kind!=='generator') return
    const doc=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:.75,did:Number(original.id.slice(1))})
    const id=this.createDesign(name,doc);n.design=id;this.blueprintChanged();return id
  }
  deployWorldNode(node: string, pose: Params = {x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:.25}): string | undefined {
    const w = this.state.spatialWorld
    if (w.placements.some(p => p.node === node)) return
    return this.replaceWorldLayout({ ...w, placements: [...w.placements, { node, pose, role: 'generator' }] })
  }
  ensureWorldHub(): string | undefined {
    const w = this.state.spatialWorld
    if (w.hub && this.state.blueprint.nodes.some(n => n.id === w.hub && n.type === 'world-source')) return w.hub
    const existing = this.state.blueprint.nodes.find(n => n.type === 'world-source')
    const id = existing?.id ?? this.addNode('world-source', 400, 320)
    if (id) { this.state.spatialWorld = { ...w, hub: id }; this.invalidate('flow') }
    return id ?? undefined
  }
  ensureWorldCore(): string | undefined {
    if (!this.hasResearch('r.dimension.worldCore')) return
    const w = this.state.spatialWorld
    if (w.core && this.state.blueprint.nodes.some(n => n.id === w.core && n.type === 'world-core')) return w.core
    const existing = this.state.blueprint.nodes.find(n => n.type === 'world-core')
    const id = existing?.id ?? this.addNode('world-core', 800, 320, undefined, {externalOpen:1})
    if (id) { this.state.spatialWorld = { ...this.state.spatialWorld, core: id, run: {key:'',seconds:0} }; this.invalidate('flow') }
    return id ?? undefined
  }

  /** Production per second of `res` (exact). */
  rate(res: string): Decimal {
    return this.produce[res] ?? new Decimal(0)
  }

  // ── Costs & purchases ───────────────────────────────────────
  upgradeCost(id: string, level = this.state.upgrades[id] ?? 0): Decimal {
    const u = R.upgrades.must(id)
    let c = new Decimal(u.baseCost).mul(Decimal.pow(u.growth, level))
    if (u.growth2) c = c.mul(Decimal.pow(u.growth2, (level * (level - 1)) / 2))
    if (u.bands) c = c.mul(Decimal.pow(u.bands.factor, Math.floor(level / u.bands.every)))
    if (u.costCurve) c = curveCost(u.costCurve, level)
    if (u.rebuildGrowth && level < (this.state.flags[`rebuild.${id}`] ?? 0)) c = new Decimal(u.baseCost).mul(Decimal.pow(u.rebuildGrowth, level)).max(1)
    return c.floor()
  }

  canAfford(cost: Record<string, DecimalSource>): boolean {
    return Object.entries(cost).every(([k, v]) => (this.state.res[k] ?? new Decimal(0)).gte(v))
  }

  private pay(cost: Record<string, DecimalSource>): void {
    for (const [k, v] of Object.entries(cost)) this.state.res[k] = this.state.res[k].sub(v)
  }
  /** Content transactions validate first, then deduct their one-time bill. */
  payCost(cost: Record<string, DecimalSource>): boolean {
    if (!this.canAfford(cost)) return false
    this.pay(cost); return true
  }

  upgradeMaxed(id: string): boolean {
    const u = R.upgrades.must(id)
    return u.max !== undefined && (this.state.upgrades[id] ?? 0) >= u.max
  }

  upgradeReady(id: string): boolean {
    const u = R.upgrades.get(id)
    return !!u && u.visible(this.state) && !this.upgradeMaxed(id) &&
      (this.state.upgrades[id] ?? 0) < (u.levelCap?.(this.state) ?? Infinity)
  }

  buyUpgrade(id: string, silent = false): boolean {
    const u = R.upgrades.get(id)
    if (!u || !this.upgradeReady(id)) return false
    const cost = { [u.currency]: this.upgradeCost(id) }
    if (!this.canAfford(cost) || this.automating && !this.canAutomatePurchase(cost, id)) return false
    this.pay(cost)
    const level = (this.state.upgrades[id] ?? 0) + 1
    this.state.upgrades[id] = level
    this.recordAction('upgrade', { id, from: level - 1, to: level, cost: { [u.currency]: cost[u.currency].toString() } })
    this.invalidate('stats')
    if (!silent) this.bus.emit('upgrade:bought', { id, level })
    return true
  }

  /**
   * Plan a bulk purchase. `n` = exact count (clamped to the cap): `cost` is the total for those levels.
   * `n = 'max'`: every affordable level; 'milestone' reaches the next ten-level reward.
   */
  upgradeBulk(id: string, n: number | 'max' | 'milestone', _chunk = 500): { k: number; cost: Decimal } {
    const u = R.upgrades.must(id)
    const L = this.state.upgrades[id] ?? 0
    const room = Math.max(0, Math.min(u.max ?? Number.MAX_SAFE_INTEGER, u.levelCap?.(this.state) ?? Number.MAX_SAFE_INTEGER) - L)
    const have = this.state.res[u.currency] ?? new Decimal(0)
    const price = (level: number) => this.upgradeCost(id, level)
    if (n === 'max') return affordableCount(price, L, have, room)
    const k = Math.max(0, Math.min(room, n === 'milestone' ? 10 - L % 10 : Math.floor(n)))
    return { k, cost: sumCosts(price, L, k) }
  }

  /** Buy up to `n` levels in one go (one event, one stats refresh). Returns levels bought. */
  buyUpgradeN(id: string, n: number): number {
    return this.actionBatch(() => {
      const u = R.upgrades.get(id)
      if (!u || !this.upgradeReady(id) || n < 1) return 0
      const level = this.state.upgrades[id] ?? 0
      const available = this.automating ? this.state.res[u.currency].sub(this.automaticCost({ [u.currency]: 0 }, id)[u.currency]) : this.state.res[u.currency]
      const room = Math.max(0, Math.min(Math.floor(n), (u.max ?? Number.MAX_SAFE_INTEGER) - level,
        (u.levelCap?.(this.state) ?? Number.MAX_SAFE_INTEGER) - level))
      const p = affordableCount(l => this.upgradeCost(id, l), level, available, room)
      if (!p.k) return 0
      this.pay({ [u.currency]: p.cost })
      this.state.upgrades[id] = level + p.k
      this.recordAction('upgrade', { id, from: level, to: level + p.k, cost: { [u.currency]: p.cost.toString() } })
      this.invalidate('stats')
      this.bus.emit('upgrade:bought', { id, level: level + p.k })
      return p.k
    })
  }

  /** Fill every capped (one-off) upgrade among `ids`, cheapest level first. Returns levels bought. */
  buyCapped(ids: string[]): number {
    return this.actionBatch(() => {
      let total = 0
      for (;;) {
        let best: string | null = null, bc: Decimal | null = null
        for (const id of ids) {
          const u = R.upgrades.get(id)
          if (!u || u.max === undefined || !this.upgradeReady(id)) continue
          const c = this.upgradeCost(id)
          if (!this.canAfford({ [u.currency]: c })) continue
          if (!bc || c.lt(bc)) { best = id; bc = c }
        }
        if (!best || !this.buyUpgrade(best, true)) break
        total++
        if (total > 10000) break
      }
      if (total) this.bus.emit('upgrade:bought', { id: ids[0], level: 0 })
      return total
    })
  }

  researchVisible(id: string): boolean {
    const r = R.research.get(id)
    if (!r || r.retired || r.disabled) return false
    if (r.campaign === 'dimension' && (!this.state.flags.ending || (r.chapter ?? 1) > Math.max(1, dimensionChapter(this.state)) + 1)) return false
    if (r.campaign === 'coating' && !this.state.flags.ending) return false
    if ((r.tier ?? 1) > this.state.ward) return false
    if (r.visibleAfter && !this.state.flags[r.visibleAfter]) return false
    if (r.visibleAfterResearch && !this.hasResearch(r.visibleAfterResearch) && !this.hasResearch(id)) return false
    if (r.gateRule) return this.state.rules[r.gateRule] !== 'unknown'
    return true
  }

  researchReady(id: string): boolean {
    const r = R.research.get(id)
    return !!r && this.researchVisible(id) && !this.researchMaxed(id) && r.requires.every(q => this.hasResearch(q))
      && this.researchLevel(id) < this.researchLimit(id)
      && Object.entries(r.requiresLevels ?? {}).every(([q, level]) => this.researchLevel(q) >= level)
      && (!r.requiresFlag || !!this.state.flags[r.requiresFlag])
      && (!r.requiresPractice || this.state.dimensionProgress.practices[r.requiresPractice] !== undefined)
  }

  research(id: string): boolean {
    const r = R.research.get(id)
    if (!r || !this.researchReady(id)) return false
    const cost = this.researchCost(id)
    if (!this.canAfford(cost) || this.automating && !this.canAutomatePurchase(cost, id)) return false
    this.pay(cost)
    this.completeResearch(r, cost)
    return true
  }

  private completeResearch(r: ResearchDef, cost: Record<string, Decimal>): void {
    const id = r.id
    const level = this.researchLevel(id) + 1
    if (level === 1) this.state.research.push(id)
    if ((r.levels ?? 1) > 1) this.state.researchLv[id] = level
    if (!this.state.researchHistory.includes(id)) this.state.researchHistory.push(id)
    // A tracked target stops being tracked once it is fully researched.
    if (this.state.pin === id && level >= this.researchLimit(id)) this.state.pin = undefined
    for (const rule of R.rules.all()) {
      if (rule.research === id || r.unlocks.rules?.includes(rule.id)) {
        if (this.state.rules[rule.id] !== 'mastered') {
          this.state.rules[rule.id] = 'mastered'
          this.bus.emit('rule:mastered', { rule: rule.id, via: 'research' })
        }
      }
    }
    this.invalidate('stats')
    this.recordAction('research', { id, level, cost: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, v.toString()])) })
    this.bus.emit('research:done', { id, level })
  }

  researchN(id: string, n = Infinity): number {
    const r = R.research.get(id), plan = this.researchBulk(id, n)
    if (!r || !plan.levels || this.automating && !this.canAutomatePurchase(plan.cost, id)) return 0
    const start = this.researchLevel(id)
    const receipts = Array.from({ length: plan.levels }, (_, i) => this.researchCostAt(id, start + i))
    return this.actionBatch(() => {
      // Settle the preview's cumulative bill once: sequential subtraction can
      // leave the last level just below its price through Decimal rounding.
      this.pay(plan.cost)
      for (const cost of receipts) this.completeResearch(r, cost)
      return plan.levels
    })
  }

  /** Currency used by a star's chart. */
  starCurrency(id: string): string {
    return SKY_CURRENCY[R.stars.get(id)?.sky ?? 'I']
  }

  /** Whether a chart is open to the player. */
  skyOpen(sky: StarSky): boolean {
    if (sky === 'paintDust') return true
    if (isPaintSky(sky)) {
      if (this.state.stars.some(id => R.stars.get(id)?.sky === sky)) return true
      const currency = SKY_CURRENCY[sky]
      return (sky === 'paintCrown' ? this.state.life.ascensions : this.state.life.unities) > 0 || this.state.res[currency]?.gt(0)
    }
    if (sky === 'I') return true
    if (sky === 'II') return this.state.ward >= 2
    if (sky === 'III') return this.state.ward >= 3
    if (sky === 'IV') return this.state.ward >= 4
    if (sky === 'V') return this.state.ward >= 5
    return this.state.life.ascensions > 0 || this.state.res.crown?.gt(0)
  }

  starReady(id: string): boolean {
    const s = R.stars.get(id)
    return !!s && this.state.ward >= (s.tier ?? 1) && this.skyOpen(s.sky ?? 'I') && !this.state.stars.includes(id) && s.requires.every(q => this.state.stars.includes(q))
      && (this.state.starHistory.includes(id) || (s.requiresResearch ?? []).every(q => this.hasResearch(q)))
  }

  lightStar(id: string): boolean {
    const s = R.stars.get(id)
    if (!s || !this.starReady(id)) return false
    const price = this.starCost(id)
    const cost = { [this.starCurrency(id)]: price }
    if (!this.canAfford(cost) || this.automating && !this.canAutomatePurchase(cost, id)) return false
    this.pay(cost)
    this.state.stars.push(id)
    applyPaintStar(this.state, id)
    if (this.state.starCosts[id] === undefined) this.state.starCosts = { ...this.state.starCosts, [id]: price }
    if (!this.state.starHistory.includes(id)) this.state.starHistory.push(id)
    for (const f of R.familiars.all()) if (s.grants?.includes(f.grant)) this.state.familiars[f.id] ??= true
    this.invalidate('stats')
    this.recordAction('star', { id, cost: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, v.toString()])) })
    this.bus.emit('star:lit', { id })
    return true
  }

  /** Stars of `sky` that can be lit right now. */
  starCost(id: string): Decimal {
    const star = R.stars.must(id)
    const rebuild = this.state.starHistory.includes(id) ? star.rebuildCost ?? star.cost : star.cost
    return Decimal.min(star.cost, this.state.starCosts[id] ?? star.cost).min(rebuild)
  }

  starsReady(sky: StarSky): string[] {
    return R.stars.all().filter(st => (st.sky ?? 'I') === sky && this.starReady(st.id)
      && this.canAfford({ [this.starCurrency(st.id)]: this.starCost(st.id) })).map(st => st.id)
  }
  /** Light every affordable star of `sky`, cheapest first, following prerequisites. Returns stars lit. */
  lightAll(sky: StarSky): number {
    return this.actionBatch(() => {
      let n = 0
      for (;;) {
        const ready = this.starsReady(sky).sort((a, b) => this.starCost(a).cmp(this.starCost(b)))
        if (!ready.length || !this.lightStar(ready[0])) break
        n++
      }
      return n
    })
  }
  reforgeGain(): Decimal {
    return R.prestige.must('reforge').gain(this.state, this.stats, this.crystallizationFactor())
  }

  /** Quality/ley bonuses increase real crystallization before either conversion. */
  crystallizationFactor(): number { return this.crownCurveFactor() ** 2 * this.leySealFactor() ** (8 / 3) }

  prestigeInput(layer: 'ascend' | 'unity'): Decimal {
    return layer === 'ascend' ? this.state.prestige.dustCycle.add(this.reforgeGain()) : this.state.prestige.crownCycle.add(this.ascendGain())
  }

  private settlePrestige(layer: ResetLayer, fraction = 1): Decimal {
    // Freeze every payout before crediting: crown resonance may improve later
    // production, but cannot retroactively crystallize the same mana twice.
    const dust = this.reforgeGain(), crowns = layer === 'reforge' ? new Decimal(0) : this.ascendGain()
    const seals = layer === 'unity' ? this.unityGain() : new Decimal(0)
    const gain = (layer === 'reforge' ? dust : layer === 'ascend' ? crowns : seals).mul(fraction).floor()
    if (!gain.gt(0)) return gain
    if (layer !== 'reforge') creditPrestige(this.state, 'reforge', dust)
    if (layer === 'unity') creditPrestige(this.state, 'ascend', crowns)
    creditPrestige(this.state, layer, gain)
    return gain
  }

  canReforge(): boolean {
    return R.prestige.must('reforge').canReset(this.state, this.stats) && this.reforgeGain().gte(1)
  }

  reforge(): Decimal {
    if (!this.canReforge()) return new Decimal(0)
    const layer = R.prestige.must('reforge')
    const gain = this.settlePrestige('reforge')
    const runTime = this.state.run.time
    this.state.life.reforges++
    if (!this.state.life.fastestReforge || runTime < this.state.life.fastestReforge) this.state.life.fastestReforge = runTime
    layer.apply(this.state, this.stats)
    this.applyCurioFloors()
    this.invalidate('stats')
    this.state.res.mana = new Decimal(this.stats.get('start.mana'))
    this.bus.emit('reforge', { gain })
    return gain
  }

  /** Stardust per minute of the current run if reforged now. */
  reforgeRate(): Decimal {
    const min = this.state.run.time / 60
    return min > 0 ? this.reforgeGain().div(min) : new Decimal(0)
  }
  /** Best stardust-per-minute seen this run. */
  reforgePeak(): Decimal {
    const r = this.state.run
    return r.peakLg !== undefined ? Decimal.pow(10, r.peakLg) : new Decimal(r.peak ?? 0)
  }

  // ── Ascension ───────────────────────────────────────────────
  /** ETA under delivered rates; separate currencies are never compared by raw amount. */
  timeToAfford(cost: Record<string, DecimalSource>): number {
    return this.affordability(cost).eta.toNumber()
  }

  affordability(cost: Record<string, DecimalSource>): { eta: Decimal; missing: string[] } {
    let eta = new Decimal(0)
    const missingIncome: string[] = []
    for (const [id, amount] of Object.entries(cost)) {
      const price = new Decimal(amount)
      if (!price.isFinite() || price.lt(0)) throw new Error(`Invalid economic price: ${id}`)
      const missing = price.sub(this.state.res[id] ?? 0)
      if (missing.lte(0)) continue
      const rate = this.rate(id)
      if (!rate.isFinite()) throw new Error(`Invalid economic income: ${id}`)
      // Ink recipes can consume stock faster than it is produced. A finite
      // nonpositive net rate cannot fund a shortfall under the current flow.
      if (rate.lte(0)) { missingIncome.push(id); continue }
      eta = eta.max(missing.div(rate))
    }
    return { eta: missingIncome.length ? new Decimal(Infinity) : eta, missing: missingIncome }
  }

  /** Automatic spending protects a selected purchase in each of its currencies. */
  private automaticCost(cost: Record<string, DecimalSource>, id?: string): Cost {
    const out = Object.fromEntries(Object.entries(cost).map(([key, amount]) => [key, new Decimal(amount)]))
    const queued = this.activeGoal(), progress = queued && goalProgress(this, queued)
    if (queued && progress?.ready) {
      if (queued.id === id) return out
      const reserve = progress.cost
      if (id && this.investmentHelpsGoal(id, out, reserve)) return out
      for (const [key, amount] of Object.entries(reserve)) if (key in out) out[key] = out[key].add(amount)
      return out
    }
    const selected = this.state.automation.target || this.state.pin
    if (!selected || selected === id) return out
    const r = R.research.get(selected), u = R.upgrades.get(selected)
    const reserve = r && this.researchReady(selected) ? this.researchCost(selected)
      : u && this.upgradeReady(selected) ? { [u.currency]: this.upgradeCost(selected) } : {}
    if (id && this.investmentHelpsGoal(id, out, reserve)) return out
    for (const key of Object.keys(out)) out[key] = out[key].add(reserve[key] ?? 0)
    return out
  }

  /** A funded target takes priority. While saving, allow one auxiliary level only
   * when its actual delivered rates shorten the target's completion time. */
  private investmentHelpsGoal(id: string, price: Cost, target: Cost): boolean {
    const u = R.upgrades.get(id), before = this.affordability(target).eta
    if (!u || !Object.keys(target).length || before.eq(0) || this.upgradeMaxed(id)) return false
    const wait = this.affordability(price).eta
    if (!wait.isFinite() || wait.gte(before)) return false
    // Drawing capacity and nesting research can improve the next configuration
    // even when the current drawing does not use the new budget. Allow a small
    // affordable capability investment, with less than five seconds of target
    // income spent, rather than freezing it behind an enormous queued bill.
    const capability = u.mods((this.state.upgrades[id] ?? 0) + 1).some(m => CAPABILITIES.has(m.stat) || m.stat === 'tune.core.sub.eff')
    const rebuilding = !!u.rebuildGrowth && (this.state.upgrades[id] ?? 0) < (this.state.flags[`rebuild.${id}`] ?? 0)
    if ((capability || rebuilding) && Object.entries(price).every(([cur, amount]) => amount.lte((this.state.res[cur] ?? new Decimal(0)).mul(.01))
      && (!target[cur] || amount.lte(this.rate(cur).gt(0) ? this.rate(cur).mul(5) : target[cur].mul('1e-6'))))) return true
    const rates = this.investmentRates(id)
    let after = wait
    for (const [cur, amount] of Object.entries(target)) {
      const held = (this.state.res[cur] ?? new Decimal(0)).add(this.rate(cur).mul(wait)).sub(price[cur] ?? 0)
      const missing = amount.sub(held).max(0), rate = rates[cur] ?? new Decimal(0)
      if (missing.gt(0) && rate.lte(0)) return false
      after = after.max(wait.add(missing.gt(0) ? missing.div(rate) : 0))
    }
    return after.isFinite() && after.lt(before.sub(.5))
  }

  investmentRates(id: string): Record<string, Decimal> {
    const flow = this.flow
    let prediction = this.investmentForecasts.get(id)
    if (prediction?.flow !== flow) {
      const s = this.economicSnapshot()
      s.upgrades[id] = (s.upgrades[id] ?? 0) + 1
      const probe = new Game(s)
      // Geometry is immutable here. Keys still invalidate changed drawing budgets
      // or rules; economic levels reuse the existing exact geometric analyses.
      probe.cache = new Map(this.cache); probe.cacheWeight = this.cacheWeight
      if (this.geometrySigils?.key === probe.geometryContextKey()) probe.geometryEngine().reuse(this.geometrySigils.engine)
      probe.productionShapes = new Map(this.productionShapes)
      probe.productionShapeBytes = this.productionShapeBytes
      // Forecasts change economic levels, not necessarily the processing drawing.
      // Keep its scalar cache; processingKey still rejects changed geometry or ink.
      probe.processingShapes = new Map(this.processingShapes)
      prediction = { flow, rates: probe.produce }
      this.investmentForecasts.set(id, prediction)
    }
    return prediction.rates
  }

  /** Own mutable economic tables; geometry stays shared and must remain read-only. */
  economicSnapshot(): GameState {
    const s: GameState = clone({ ...this.state, speedrun: undefined, worldEnding: undefined, designs: {}, designOrder: [] })
    // Forecasts only read drawings. Mutable economic state is isolated above.
    s.designs = this.state.designs; s.designOrder = this.state.designOrder; s.worldEnding = this.state.worldEnding
    s.res = Object.fromEntries(Object.entries(this.state.res).map(([id, n]) => [id, new Decimal(n)]))
    s.starCosts = Object.fromEntries(Object.entries(this.state.starCosts).map(([id, n]) => [id, new Decimal(n)]))
    s.run.manaTotal = new Decimal(this.state.run.manaTotal); s.run.insightTotal = new Decimal(this.state.run.insightTotal)
    for (const key of ['manaTotal', 'stardustTotal', 'crownTotal', 'sealTotal'] as const) s.life[key] = new Decimal(this.state.life[key])
    s.prestige = Object.fromEntries(Object.entries(this.state.prestige).map(([k, v]) => [k, new Decimal(v)])) as GameState['prestige']
    return s
  }

  canAutomatePurchase(cost: Record<string, DecimalSource>, id?: string): boolean {
    return this.canAfford(this.automaticCost(cost, id))
  }

  prestigeTarget(layer: 'ascend' | 'unity'): string {
    const configured = layer === 'ascend' ? this.state.automation.ascendTarget : this.state.automation.unityTarget
    // All three crown investments develop this cycle. A distant production
    // level must not prevent an affordable dust or crown-yield improvement.
    const fallback = layer === 'ascend' ? ['u.crown.force', 'u.crown.dust', 'u.crown.yield']
      .filter(id => !this.upgradeMaxed(id))
      .sort((a, b) => this.upgradeCost(a).div(a === 'u.crown.force' ? 2 : 1)
        .cmp(this.upgradeCost(b).div(b === 'u.crown.force' ? 2 : 1)))[0] ?? '' : 'u.law.force'
    const id = configured || fallback, u = R.upgrades.get(id)
    return u && u.currency === (layer === 'ascend' ? 'crown' : 'seal') && !this.upgradeMaxed(id) ? id : ''
  }

  /** Resource-focused unity also funds a production level, so its next cycle
   * has a stronger foundation instead of exchanging all ordinary growth for a lane. */
  prestigeTargets(layer: 'ascend' | 'unity'): string[] {
    if (layer === 'ascend' && this.state.life.unities > 0 && this.crownRebuildCost().gt(0))
      return R.upgrades.all().filter(u => u.group === 'crown' && (this.state.upgrades[u.id] ?? 0) < (this.state.flags[`rebuild.${u.id}`] ?? 0)).map(u => u.id)
    const target = this.prestigeTarget(layer)
    if (!target) return []
    const targets = [...new Set([target, ...(layer === 'unity' && target.startsWith('u.law.') ? ['u.law.force'] : [])])]
    // A cheap crown lane improves the next cycle's funding. Include it in
    // the visible automatic bill, rather than repeatedly settling the exact
    // production bill and leaving no seals for this useful auxiliary growth.
    if (layer === 'unity' && target.startsWith('u.law.') && !targets.includes('u.law.crown')
      && this.familiarEnabled('fam.unity') && this.hasGrant('familiar.unity')
      && this.upgradeCost('u.law.crown').lte(targets.reduce((sum, id) => sum.add(this.upgradeCost(id)), new Decimal(0)).mul(Game.unityCrownBudgetShare)))
      targets.push('u.law.crown')
    return targets
  }

  prestigeTargetCost(layer: 'ascend' | 'unity'): Decimal {
    if (layer === 'ascend' && this.state.life.unities > 0 && this.crownRebuildCost().gt(0)) return this.crownRebuildCost()
    return this.prestigeTargets(layer).reduce((sum, id) => sum.add(this.upgradeCost(id)), new Decimal(0))
  }

  automationProtected(layer: ResetLayer): boolean {
    if (this.canAdvanceWard() || Game.readyGoalChecks.some(check => check(this))) return true
    const queued = this.activeGoal()
    const queuedStatus = queued && goalProgress(this, queued)
    if (queuedStatus?.ready) {
      const currency = layer === 'reforge' ? 'stardust' : layer === 'ascend' ? 'crown' : 'seal'
      // First fund the required prestige currency; accumulating a material that
      // the same reset clears must not lock this research queue forever.
      if (queuedStatus.cost[currency]?.gt(this.state.res[currency] ?? 0)) return false
      if (layer !== 'unity' && queuedStatus.cost.seal?.gt(this.state.res.seal) && this.canUnify()) return true
    }
    // Continuous short grades must not permanently suppress upper growth. A
    // payable goal wins immediately; accumulated funds are protected by the
    // actual post-investment comparison instead of an unconditional ETA window.
    if (queuedStatus?.ready && (this.canAfford(queuedStatus.cost)
      || this.resetDelaysFundedGoal(layer, queuedStatus.cost, this.goalFunding(queuedStatus.cost).eta))) return true
    const selected = this.state.automation.target || this.state.pin
    if (selected && selected !== queued?.id) {
      const r = R.research.get(selected), u = R.upgrades.get(selected)
      // Automatic research saving uses the same funded-goal comparison before
      // queues unlock. Otherwise a succession of short early grades locks the
      // whole chapter's ascension loop. A player's explicit pin keeps its hold.
      if (r && this.researchReady(selected)) {
        const cost = this.researchCost(selected)
        if (this.state.automation.target) {
          if (this.canAfford(cost) || this.resetDelaysFundedGoal(layer, cost, this.goalFunding(cost).eta)) return true
        } else if (this.timeToAfford(cost) <= 900) return true
      }
      if (u && this.upgradeReady(selected) && !['crown', 'seal'].includes(u.currency)) return true
    }
    if (layer === 'reforge' && (this.canAdvanceWard() || this.state.automation.clockProtectAscend && this.automaticResetReady('ascend'))) return true
    // Ascension preserves the entire accumulated unity payout. Only a ready
    // chapter purchase or an explicit working-resource goal needs protection.
    if (layer === 'ascend' && this.canAdvanceWard()) return true
    return false
  }

  /** Protect accumulated research money when resetting would move its ETA back.
   * A stronger permanent investment is still allowed to outweigh the loss. */
  private resetDelaysFundedGoal(layer: ResetLayer, cost: Cost, before: Decimal): boolean {
    if (!before.gt(0) || !before.isFinite()) return false
    const depth = { reforge: 0, ascend: 1, unity: 2, never: 3 }
    const cleared = (id: string) => depth[R.resources.get(id)?.resetOn ?? 'never'] <= depth[layer]
    if (!Object.entries(cost).some(([id, amount]) => cleared(id) && amount.gt(0) && (this.state.res[id] ?? new Decimal(0)).gte(amount.mul(.5)))) return false
    const target = layer === 'reforge' ? 'f.fire' : this.prestigeTarget(layer)
    const rates = target ? this.investmentRates(target) : this.produce
    let after = new Decimal(0)
    for (const [id, amount] of Object.entries(cost)) {
      const held = cleared(id) ? new Decimal(0) : this.state.res[id] ?? new Decimal(0)
      const needed = amount.sub(held).max(0), rate = rates[id] ?? new Decimal(0)
      if (needed.gt(0) && rate.lte(0)) return true
      after = after.max(needed.gt(0) ? needed.div(rate) : 0)
    }
    return after.gte(before)
  }

  automaticResetReady(layer: 'ascend' | 'unity'): boolean {
    if (this.automationProtected(layer)) return false
    if (layer === 'unity' && !this.recoveryInvestmentsReady()) return false
    if (layer === 'ascend' ? !this.canAscend() : !this.canUnify()) return false
    const gain = layer === 'ascend' ? this.ascendGain() : this.unityGain()
    if (layer === 'ascend') {
      const rebuild = this.crownRebuildCost()
      if (rebuild.gt(0)) return rebuild.gt(this.state.res.crown) && gain.add(this.state.res.crown).gte(rebuild)
      // After restoring crowns, finish the working foundation before another
      // ascension clears it. Cheap crown levels must not create a reset storm.
      if (!this.recoveryInvestmentsReady()) return false
    }
    const currency = layer === 'ascend' ? 'crown' : 'seal'
    const goal = this.activeGoal(), status = goal && goalProgress(this, goal)
    const required = status?.ready ? status.cost[currency]?.sub(this.state.res[currency] ?? 0) : undefined
    if (required?.gt(0)) return gain.gte(required)
    const target = this.prestigeTarget(layer)
    if (target) {
      const missing = this.prestigeTargetCost(layer).sub(this.state.res[currency] ?? 0)
      return missing.gt(0) && gain.gte(missing)
    }
    return gain.gte(layer === 'ascend' ? this.state.automation.ascendGain : this.state.automation.unityGain)
  }

  /** A normal automatic unity completes the previous rebuild before clearing it
   * again. Manual early resets remain available through the ordinary button. */
  recoveryInvestmentsReady(): boolean {
    return R.upgrades.all().filter(u => u.rebuildGrowth && u.visible(this.state))
      .every(u => (this.state.upgrades[u.id] ?? 0) >= (this.state.flags[`rebuild.${u.id}`] ?? 0))
      && (!(this.state.life.ascensions || this.state.life.unities) || this.rebuildStars().length === 0)
  }

  private rebuildStars(): string[] {
    return this.state.starHistory.filter(id => {
      const star = R.stars.get(id)
      return star && !this.state.stars.includes(id) && this.state.ward >= (star.tier ?? 1) && this.skyOpen(star.sky ?? 'I')
    })
  }

  crownRebuildCost(): Decimal {
    return R.upgrades.all().filter(u => u.group === 'crown').reduce((sum, u) => sum.add(
      this.upgradeBulk(u.id, Math.max(0, (this.state.flags[`rebuild.${u.id}`] ?? 0) - (this.state.upgrades[u.id] ?? 0))).cost), new Decimal(0))
      .add(this.rebuildStars().filter(id => this.starCurrency(id) === 'crown').reduce((sum, id) => sum.add(this.starCost(id)), new Decimal(0)))
  }

  /** Earn the currencies needed to restore paid rights before a pure supply
   * phase can leave the working economy at zero. No currency is awarded. */
  recoveryFundingCost(): Cost {
    const costs: Cost = {}
    for (const u of R.upgrades.all()) {
      if (!u.rebuildGrowth || !u.visible(this.state)) continue
      const levels = Math.max(0, (this.state.flags[`rebuild.${u.id}`] ?? 0) - (this.state.upgrades[u.id] ?? 0))
      if (levels && !['crown', 'stardust', 'seal'].includes(u.currency))
        costs[u.currency] = (costs[u.currency] ?? new Decimal(0)).add(this.upgradeBulk(u.id, levels).cost)
    }
    // Restore ordinary production first: it funds subsequent resets and materials.
    if (costs.mana?.gt(this.state.res.mana)) return { mana: costs.mana }
    for (const [layer, currency, bill] of [
      ['ascend', 'crown', this.crownRebuildCost()], ['reforge', 'stardust', this.stardustRebuildCost()],
    ] as const) {
      const missing = bill.sub(this.state.res[currency]).max(0)
      if (!missing.gt(0)) continue
      const amount = R.prestige.must(layer).amountForGain?.(this.state, this.stats, missing, this.crystallizationFactor())
      const deficit = amount?.sub(this.state.run.manaTotal).max(0)
      if (deficit?.gt(0)) return { mana: this.state.res.mana.add(deficit) }
    }
    return Object.fromEntries(Object.entries(costs).filter(([id, amount]) => amount.gt(this.state.res[id] ?? 0)))
  }

  supplyGoalCost(cost: Cost): Cost {
    if (this.canAfford(cost) || this.recoveryInvestmentsReady()) return cost
    const rebuild = this.recoveryFundingCost()
    return Object.keys(rebuild).length ? rebuild : cost
  }

  nextPurchaseTime(group: import('./types').UpgradeDef['group'], learnedOnly = false): number {
    const visibility = group === 'workshop' && this.state.life.reforges === 0 && this.state.run.manaTotal.lt(100) && this.rate('mana').gt(0)
      ? new Decimal(100).sub(this.state.run.manaTotal).div(this.rate('mana')).toNumber() : Infinity
    return Math.min(visibility, ...R.upgrades.all().filter(u => u.group === group && u.visible(this.state) && !this.upgradeMaxed(u.id)
      && (!learnedOnly || (this.state.upgrades[u.id] ?? 0) < (this.state.flags[`rebuild.${u.id}`] ?? 0)))
      .map(u => this.timeToAfford(this.automaticCost({ [u.currency]: this.upgradeCost(u.id) }, u.id))))
  }

  /** Rebuild the paid star-forge foundation after unity using earned stardust. */
  stardustRebuildCost(): Decimal {
    return R.upgrades.all().filter(u => u.group === 'forge' && u.visible(this.state))
      .reduce((sum, u) => sum.add(this.upgradeBulk(u.id, Math.max(0, (this.state.flags[`rebuild.${u.id}`] ?? 0) - (this.state.upgrades[u.id] ?? 0))).cost), new Decimal(0))
      .add(this.rebuildStars().filter(id => this.starCurrency(id) === 'stardust').reduce((sum, id) => sum.add(this.starCost(id)), new Decimal(0)))
  }

  nextForgeRecoveryTime(): number {
    if (!(this.state.life.ascensions || this.state.life.unities) || this.automationProtected('reforge')) return Infinity
    // A single profitable rebuild restores the entire old foundation. Resetting
    // for each next fire level would repeatedly wipe the working mana economy.
    const desired = this.stardustRebuildCost().sub(this.state.res.stardust).max(0)
    if (!desired.gt(0)) return Infinity
    const amount = R.prestige.must('reforge').amountForGain?.(this.state, this.stats, desired, this.crystallizationFactor())
    return amount && this.rate('mana').gt(0) ? amount.sub(this.state.run.manaTotal).max(0).div(this.rate('mana')).toNumber() : Infinity
  }

  nextResearchTime(): number {
    return Math.min(Infinity, ...R.research.all().filter(r => this.researchReady(r.id) && (!this.state.automation.scribeOnlyKnown || this.hasResearched(r.id))).map(r => this.timeToAfford(this.automaticCost(this.researchCost(r.id), r.id))))
  }

  nextChartTime(): number {
    return Math.min(Infinity, ...this.state.starHistory.filter(id => this.starReady(id) && this.starCurrency(id) === 'stardust')
      .map(id => this.timeToAfford(this.automaticCost({ stardust: this.starCost(id) }, id))))
  }

  nextPrestigeTime(layer: 'ascend' | 'unity'): number {
    const target = this.prestigeTarget(layer), currency = layer === 'ascend' ? 'crown' : 'seal'
    const goal = this.activeGoal(), status = goal && goalProgress(this, goal)
    const required = status?.ready ? status.cost[currency]?.sub(this.state.res[currency] ?? 0) : undefined
    if (!required?.gt(0) && target && this.canAfford({ [currency]: this.prestigeTargetCost(layer) })) return 0
    if (layer === 'ascend' && !this.state.stars.includes('s2.gate')) return Infinity
    if (layer === 'unity' && (this.state.ward < 4 || !this.unityDesignOk())) return Infinity
    const rebuild = layer === 'ascend' && this.state.life.unities > 0 ? this.crownRebuildCost() : new Decimal(0)
    if (!rebuild.gt(0) && this.state.life.unities > 0 && !this.recoveryInvestmentsReady()) return Infinity
    const desired = rebuild.gt(0) ? rebuild.sub(this.state.res.crown).max(1)
      : required?.gt(0) ? required : target ? this.prestigeTargetCost(layer).sub(this.state.res[currency] ?? 0).max(1)
        : new Decimal(layer === 'ascend' ? this.state.automation.ascendGain : this.state.automation.unityGain)
    const amount = R.prestige.must(layer).amountForGain?.(this.state, this.stats, desired, this.crystallizationFactor())
    if (!amount || this.rate('mana').lte(0)) return Infinity
    return amount.sub(this.state.run.manaTotal).max(0).div(this.rate('mana')).toNumber()
  }

  private automationWake(): number {
    let next = Infinity
    const weighted = weightedSupply(this)
    if (weighted) next = this.state.automation.supplyCurrency !== weighted.currency ? 0 : weighted.next
    const goal = this.activeGoal()
    if (goal && this.hasGrant('automation.queue') && this.familiarEnabled('fam.queue')) next = Math.min(next, goalStatus(this, goal).seconds)
    if (goal && this.state.automation.supply && this.familiarEnabled('fam.queue')) {
      const status = goalProgress(this,goal)
      if (status.ready) {
        const cost=this.supplyGoalCost(this.settlementFundingCost(status.cost) ?? status.cost),choice=scheduleSupply(this,cost),plan=choice?.currency?this.state.supplyPlans[choice.currency]:undefined
        if(choice && choice.eta.lte(this.affordability(cost).eta))
          next=Math.min(next,plan && blueprintMeaning(this.supplyBlueprint(plan))!==blueprintMeaning(this.state.blueprint)?0:choice.phase.toNumber())
      }
    }
    for (const f of R.familiars.all()) {
      if (!this.familiarEnabled(f.id) || !this.hasGrant(f.grant) || f.pauseReason?.(this)) continue
      if (f.upgrade && this.upgradeMaxed(f.upgrade)) continue
      const time = f.nextIn ? f.nextIn(this) : f.upgrade ? this.timeToAfford(this.automaticCost({ [R.upgrades.must(f.upgrade).currency]: this.upgradeCost(f.upgrade) }, f.upgrade)) : 0
      next = Math.min(next, time)
    }
    // Passive monetary unlocks use the same half-second clock as familiars.
    if (!this.state.flags.altar) {
      const remaining = new Decimal(BAL.altarUnlockMana).sub(this.state.life.manaTotal)
      if (remaining.lte(0)) next = Math.min(next, 0)
      else if (this.rate('mana').gt(0)) next = Math.min(next, remaining.div(this.rate('mana')).toNumber())
    }
    const floors = this.curioFloors()
    for (const [id, level] of Object.entries(floors)) {
      const upgrade = R.upgrades.get(id)
      if (upgrade?.visible(this.state) && Math.min(upgrade.max ?? Infinity, level) > (this.state.upgrades[id] ?? 0)) { next = Math.min(next, 0); break }
    }
    // The condenser's first visibility threshold can activate an earned
    // curio floor without a familiar. It must still wake the event clock.
    if ((floors['u.condense'] ?? 0) > (this.state.upgrades['u.condense'] ?? 0) && !R.upgrades.must('u.condense').visible(this.state)) {
      const remaining = new Decimal(BAL.condenseUnlockMana).sub(this.state.run.manaTotal)
      if (remaining.lte(0)) next = Math.min(next, 0)
      else if (this.rate('mana').gt(0)) next = Math.min(next, remaining.div(this.rate('mana')).toNumber())
    }
    if (!Number.isFinite(next)) return Infinity
    return Math.max(1, Math.ceil((next + this.state.automationPhase - 1e-9) / 0.5)) * 0.5 - this.state.automationPhase
  }

  /** Exact candidates for sqrt-yield/minute on a constant-rate segment, sampled on the same clock. */
  private observeReforgePeak(span: number): void {
    if (span < .5 - this.state.automationPhase) return
    const rate = this.rate('mana')
    if (!rate.gt(0)) return
    const s = this.state, mana = s.run.manaTotal, time = s.run.time
    const reforge = R.prestige.must('reforge')
    const threshold = reforge.thresholdForState?.(s) ?? reforge.threshold ?? 1e8
    const first = new Decimal(threshold).sub(mana).max(0).div(rate).toNumber()
    const critical = time - mana.div(rate).mul(2).toNumber()
    const quantize = (t: number) => Math.max(1, Math.ceil((t + s.automationPhase - 1e-9) / 0.5)) * 0.5 - s.automationPhase
    for (const offset of new Set([quantize(first), quantize(critical), quantize(critical) - 0.5, span - ((s.automationPhase + span) % 0.5)])) {
      if (offset <= 0 || offset > span + 1e-9) continue
      s.run.manaTotal = mana.add(rate.mul(offset)); s.run.time = time + offset
      if (this.canReforge()) {
        const r = this.reforgeRate()
        if (r.gt(this.reforgePeak())) { s.run.peakLg = resetRateLog(r); delete s.run.peak }
      }
    }
    s.run.manaTotal = mana; s.run.time = time
  }

  /** Forecast mastered drawings, including explicitly enabled saved supply plans.
   * No drawings, currency, research or real-game events are invented. */
  private forecastRecovery(layer: ResetLayer, target: string, funded: boolean): number {
    const stats = this.stats, flow = this.flow, cached = this.recoveryForecasts.get(layer)
    const payout = layer === 'reforge' ? this.reforgeGain() : layer === 'ascend' ? this.ascendGain() : this.unityGain()
    const key = `${target}:${funded}:${payout.max(1).log2().floor()}`
    if (cached?.stats === stats && cached.flow === flow && cached.key === key) return cached.seconds
    const useSupply = this.state.automation.supply && this.familiarEnabled('fam.queue') && this.hasGrant('automation.queue')
    const plans = useSupply ? Object.values(this.state.supplyPlans).filter(p => this.supplyPlanValid(p)) : []
    const manaRate = (game: Game) => plans.reduce((best, plan) => best.max(game.supplyRates(plan).mana ?? 0), game.rate('mana'))
    const goal = manaRate(this)
    if (goal.lte(0)) return Infinity
    const state = clone(this.state)
    state.speedrun = undefined
    state.res = Object.fromEntries(Object.entries(this.state.res).map(([id, amount]) => [id, new Decimal(amount)]))
    state.run.manaTotal = new Decimal(this.state.run.manaTotal); state.run.insightTotal = new Decimal(this.state.run.insightTotal)
    for (const key of ['manaTotal', 'stardustTotal', 'crownTotal', 'sealTotal'] as const) state.life[key] = new Decimal(this.state.life[key])
    state.prestige = Object.fromEntries(Object.entries(this.state.prestige).map(([k, v]) => [k, new Decimal(v)])) as GameState['prestige']
    state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
    state.automation.target = ''; state.pin = undefined
    const g = new Game(state)
    // The forecast has identical drawings and fixed trial baselines. Reuse scalar
    // geometry records; their revision/context keys still invalidate when needed.
    // Reanalysing the whole library for every reset preview blocks large saves.
    g.curveKey = this.curveKey; g.curveP = this.curveP
    g.curveScores = new Map(this.curveScores)
    g.qualityScores = new Map(this.qualityScores)
    g.nestedScores = new Map(this.nestedScores)
    // Forecast the current geometric quality while rebuilding its economic
    // investment. Geometry is immutable here; full reanalysis belongs to play.
    g.analysisFor = id => this.analysisFor(id)
    g.productionShape = id => this.productionShape(id)
    g.analyzeDoc = (doc, id) => this.analyzeDoc(doc, id)
    g.bestCurveP = () => this.bestCurveP()
    // The forecast restores a mastered build; it does not discover new drawing
    // achievements. Rechecking every library entry at each tiny investment
    // would add unrelated geometry work to an economic estimate.
    g.checkUnlocks = () => {}
    const gain = layer === 'reforge' ? g.reforge() : layer === 'ascend' ? g.ascend() : g.unify()
    if (gain.lte(0)) return Infinity
    if (funded && target) for (const id of layer === 'reforge' ? [target] : this.prestigeTargets(layer)) {
      if (layer === 'ascend' && g.crownRebuildCost().gt(0))
        g.buyUpgradeN(id, Math.max(0, (g.state.flags[`rebuild.${id}`] ?? 0) - (g.state.upgrades[id] ?? 0)))
      else g.buyUpgrade(id)
    }
    const upgrades = Object.entries(this.state.upgrades).filter(([id, level]) => level > (g.state.upgrades[id] ?? 0))
    const stars = [...new Set([...this.state.stars, ...this.rebuildStars()])].sort((a, b) => this.starCost(a).cmp(this.starCost(b)))
    let seconds = 0
    for (let step = 0; step < 256 && seconds <= 900; step++) {
      for (const [id, level] of upgrades) g.buyUpgradeN(id, Math.max(0, level - (g.state.upgrades[id] ?? 0)))
      for (const id of stars) if (!g.state.stars.includes(id)) g.lightStar(id)
      if (manaRate(g).gte(goal)) {
        this.recoveryForecasts.set(layer, { stats, flow, key, seconds }); return seconds
      }
      // Use the same real delivery and paid-rebuild priority as goal automation.
      // A saved pure-material phase may have zero mana while a known ordinary
      // configuration can still fund the next reset or restoration purchase.
      const funding = g.recoveryFundingCost()
      const choice = useSupply ? scheduleSupply(g, funding) : undefined
      const plan = choice?.currency ? g.state.supplyPlans[choice.currency] : undefined
      if (plan && choice!.eta.lte(g.affordability(funding).eta)) {
        g.state.automation.supplyCurrency = choice!.currency
        g.applySupplyPlan(plan)
      }
      const missingStar = (currency: string) => stars.some(id => !g.state.stars.includes(id) && g.starCurrency(id) === currency)
      const crown = upgrades.some(([id, level]) => R.upgrades.must(id).currency === 'crown' && (g.state.upgrades[id] ?? 0) < level) || missingStar('crown')
      const dust = upgrades.some(([id, level]) => R.upgrades.must(id).currency === 'stardust' && (g.state.upgrades[id] ?? 0) < level) || missingStar('stardust')
      const rebuildCost = (currency: string) => upgrades.filter(([id]) => R.upgrades.must(id).currency === currency)
        .reduce((sum, [id, level]) => sum.add(g.upgradeBulk(id, Math.max(0, level - (g.state.upgrades[id] ?? 0))).cost), new Decimal(0))
        .add(stars.filter(id => !g.state.stars.includes(id) && g.starCurrency(id) === currency).reduce((sum, id) => sum.add(g.starCost(id)), new Decimal(0)))
      const crownCost = crown ? rebuildCost('crown') : new Decimal(0)
      const dustCost = dust ? rebuildCost('stardust') : new Decimal(0)
      if (crown && g.canAscend() && g.ascendGain().add(g.state.res.crown).gte(crownCost)) { g.ascend(); seconds += .5; continue }
      if (dust && g.canReforge() && g.reforgeGain().add(g.state.res.stardust).gte(dustCost)) { g.reforge(); seconds += .5; continue }
      const times = upgrades.filter(([id, level]) => (g.state.upgrades[id] ?? 0) < level).map(([id]) => g.timeToAfford({ [R.upgrades.must(id).currency]: g.upgradeCost(id) }))
      if (crown) {
        const desired = crownCost.sub(g.state.res.crown).max(1)
        const amount = R.prestige.must('ascend').amountForGain?.(g.state, g.stats, desired, g.crystallizationFactor())
        if (amount && g.rate('mana').gt(0)) times.push(amount.sub(g.state.run.manaTotal).max(0).div(g.rate('mana')).toNumber())
      }
      if (dust && g.rate('mana').gt(0)) {
        const desired = dustCost.sub(g.state.res.stardust).max(1)
        const amount = R.prestige.must('reforge').amountForGain?.(g.state, g.stats, desired, g.crystallizationFactor())
        if (amount) times.push(amount.sub(g.state.run.manaTotal).max(0).div(g.rate('mana')).toNumber())
      }
      // Late-game prices can take far less than a nanosecond. They still need
      // the next half-second resource boundary, rather than an unknown result.
      const eta = Math.min(...times.filter(t => Number.isFinite(t) && t > 0))
      if (!Number.isFinite(eta)) break
      const dt = Math.min(900 - seconds, Math.max(.5, Math.ceil(eta * 2) / 2))
      if (dt <= 0) break
      g.tick(dt); seconds += dt
    }
    // Available mastered configurations may lack a rebuild material channel.
    // Report that actionable supply gap rather than implying more idle time
    // can restore it. Prestige currencies have their own settlement paths.
    const missing = [...new Set(upgrades.filter(([id, level]) => (g.state.upgrades[id] ?? 0) < level)
      .map(([id]) => R.upgrades.must(id).currency)
      .filter(currency => !['stardust', 'crown', 'seal'].includes(currency) && g.rate(currency).lte(0)
        && !plans.some(plan => (g.supplyRates(plan)[currency] ?? new Decimal(0)).gt(0))))].sort()
    this.recoveryForecasts.set(layer, { stats, flow, key, seconds: Infinity, missing })
    return Infinity
  }

  /** Supply gaps from the last forecast for the same economy and drawings. */
  recoveryMissingIncome(layer: ResetLayer): string[] {
    const cached = this.recoveryForecasts.get(layer)
    return cached?.stats === this.stats && cached.flow === this.flow ? [...(cached.missing ?? [])] : []
  }

  /** Shared preview for UI, player buttons and reset policies. */
  prestigePreview(layer: ResetLayer, options: { recovery?: boolean } = {}) {
    const currency = layer === 'reforge' ? 'stardust' : layer === 'ascend' ? 'crown' : 'seal'
    const gain = layer === 'reforge' ? this.reforgeGain() : layer === 'ascend' ? this.ascendGain() : this.unityGain()
    const target = layer === 'reforge' ? 'f.fire' : this.prestigeTarget(layer)
    const available = (this.state.res[currency] ?? new Decimal(0)).add(gain)
    const affordable = R.upgrades.all().filter(u => u.currency === currency && !this.upgradeMaxed(u.id) && this.upgradeCost(u.id).lte(available)).map(u => u.id)
    const targets = layer === 'reforge' ? [target] : this.prestigeTargets(layer)
    const targetCost = target ? layer === 'reforge' ? this.upgradeCost(target) : this.prestigeTargetCost(layer) : new Decimal(0)
    const production = targets.includes('u.law.force') ? 'u.law.force' : target
    const u = production ? R.upgrades.get(production) : undefined
    const next = u?.mods((this.state.upgrades[production] ?? 0) + 1).find(m => m.stat === 'output.mul' && m.op === 'mul')
    const current = u?.mods(this.state.upgrades[production] ?? 0).find(m => m.stat === 'output.mul' && m.op === 'mul')
    const multiplier = next ? modValue(next).div(current ? modValue(current) : 1) : new Decimal(1)
    const prospective = { ...this.state, life: { ...this.state.life,
      ascensions: this.state.life.ascensions + Number(layer === 'ascend'), unities: this.state.life.unities + Number(layer === 'unity') } }
    const kept = this.state.stars.filter(id => {
      const st = R.stars.get(id)
      return st && (layer === 'reforge' || chartPermanent(prospective, st) || layer === 'ascend' && (['III', 'IV', 'V', 'crown'].includes(st.sky ?? 'I') || st.sky === 'II' && this.stats.get('keep.skyII') > 0))
    }).length
    const recoverySeconds = options.recovery === false ? Infinity : this.forecastRecovery(layer, target, available.gte(targetCost))
    const rebuilding = layer === 'ascend' && this.state.life.unities > 0 && this.crownRebuildCost().gt(0)
    return { layer, currency, gain, target, targets, targetCost, affordable, multiplier, keptStars: kept, researchKept: this.researchCount(), recoverySeconds, rebuilding }
  }

  /** Reading geometry limits never writes progression, including on cold UI reads. */
  precision(): number {
    if (this.hasResearch('r.boundary.precision')) return 0
    if (this.state.inkWorld) return Math.min(this.stats.get('precision'), this.state.inkWorld.usage.precision)
    const raw = this.stats.get('precision')
    // Withdrawn boundary studies could leave a zero historical record.
    return Math.max(R.stats.must('precision').min ?? 0, Math.min(raw, this.state.life.precisionBest))
  }
  /** Commit permanent precision at initialization and capability changes, before
   * notifying readers. Temporary ink-world / boundary limits are not receipts. */
  private rememberPrecision(): void {
    if (!R.stats.has('precision') || this.hasResearch('r.boundary.precision') || this.state.inkWorld) return
    this.state.life.precisionBest = this.precision()
  }
  ascendGain(): Decimal {
    return R.prestige.get('ascend')?.gain(this.state, this.stats, this.crystallizationFactor()) ?? new Dec(0)
  }
  /** Meaningful fixed-baseline curve quality gives a bounded crown multiplier. */
  crownCurveFactor(): number {
    if (this.state.ward < 4 || !R.stats.has('crown.curveDiv')) return 1
    const q = this.bestCurveP()
    return 1 + this.stats.get('crown.curveBonus') * q / (q + this.stats.get('crown.curveDiv'))
  }

  canAscend(): boolean {
    const layer = R.prestige.get('ascend')
    return !!layer && layer.canReset(this.state, this.stats) && this.ascendGain().gte(1)
  }

  ascend(): Decimal {
    if (!this.canAscend()) return new Decimal(0)
    const layer = R.prestige.must('ascend')
    const gain = this.settlePrestige('ascend')
    this.state.life.ascensions++
    layer.apply(this.state, this.stats)
    this.applyCurioFloors()
    this.invalidate('stats')
    this.state.res.mana = new Decimal(this.stats.get('start.mana'))
    const dust = R.stats.has('start.stardust') ? this.stats.get('start.stardust') : 0
    if (dust > 0) this.state.res.stardust = this.state.res.stardust.add(dust)
    this.bus.emit('ascend', { gain })
    return gain
  }

  // ── Unity (chapter IV) ──────────────────────────────────────
  unityGain(): Decimal {
    // Ley discovery can grant crowns and invalidate stats; settle it before reading either.
    const f = this.crystallizationFactor()
    return R.prestige.get('unity')?.gain(this.state, this.stats, f) ?? new Dec(0)
  }
  // ── Ley map (chapter V) ──
  leyOpen(): boolean {
    return R.stats.has('ley.lines') && this.state.ward >= 5 && this.hasResearch('r.ley')
  }
  leyNamedReady(id: string): boolean {
    const n = R.leyNamed.get(id)
    return !!n && this.leyOpen()
  }
  /** Slot-using facilities are ley points; active generator sigils receive the multiplier. */
  leyPoints(): LeyPoint[] {
    // Resolve legacy default positions before filtering: toggling a generator must
    // not rotate the other points whose layout has not yet been saved.
    const nodes = this.state.blueprint.nodes.filter(n => R.nodes.get(n.type)?.usesSlot)
    const active = this.activeSigilNodes()
    return nodes.flatMap((n, i) => {
      if (!this.nodeUsesSlot(n)) return []
      const p = this.state.ley.pos[n.id] ?? defaultLeyPos(i, nodes.length)
      const gen = n.type === 'sigil' && active.has(n.id) && !!n.design && this.productionShape(n.design)?.kind === 'generator'
      return [{ id: n.id, x: p.x, y: p.y, gen }]
    })
  }
  leyCtx(): LeyCtx {
    const ctx = this.ctx()
    return { tol: this.stats.get('ley.tol'), maxLines: Math.floor(this.stats.get('ley.lines')), tune: ctx.tune,
      namedActive: id => this.namedCollected(id, true) }
  }
  peekLey(): LeyAnalysis | undefined { return this._ley }

  ley(): LeyAnalysis {
    if (this._ley) return this._ley
    const a = analyzeLey(this.leyPoints(), this.state.ley.lines, this.leyCtx(), R.leyRules.all(), R.leyNamed.all())
    this._ley = a
    const fresh = a.named.filter(id => this.rememberNamedDiscovery(id, true))
    if (fresh.length) this.recordAction('discovery', { leyDiscovered: fresh })
    return a
  }
  setLey(ley: LeyState): void {
    if (JSON.stringify(this.state.ley) === JSON.stringify(ley)) return
    this.state.ley = clone(ley)
    this.recordAction('ley', { layout: this.state.ley })
    this.invalidate('flow')
  }
  saveLeyPreset(name: string, replaceId?: string): string | null {
    const label = name.trim().slice(0, 40)
    const old = replaceId ? this.state.leyPresets.find(p => p.id === replaceId) : undefined
    if (!label || (replaceId && !old) || (!old && this.state.leyPresets.length >= LEY_PRESET_LIMIT)) return null
    const preset = { id: old?.id ?? this.uid('lp'), name: label, layout: captureLey(this.state.ley, this.leyPoints()) }
    this.state.leyPresets = old ? this.state.leyPresets.map(p => p === old ? preset : p) : [...this.state.leyPresets, preset]
    this.bus.emit('change', undefined)
    return preset.id
  }
  removeLeyPreset(id: string): void {
    this.state.leyPresets = this.state.leyPresets.filter(p => p.id !== id)
    this.bus.emit('change', undefined)
  }
  /** From ward V, unity seals × (1 + log₂ of the mean generator ley multiplier). */
  leySealFactor(): number {
    if (!this.leyOpen()) return 1
    return 1 + Math.log2(Math.max(1, this.ley().mean)) * this.stats.get('seal.ley')
  }
  canUnify(): boolean {
    const layer = R.prestige.get('unity')
    return !!layer && layer.canReset(this.state, this.stats) && this.unityDesignOk() && this.unityGain().gte(1)
  }
  /** Best generator drawn with at least one curve (arc, rose, cycloid, spiral). */
  private curveKey = ''
  private curveP = 0
  private curveScores = new Map<string, { key: string; q: number }>()
  private curveBenchmarks = new Map<string, ReturnType<Game['curveQuality']>>()
  private curveProofContexts = new WeakMap<ReturnType<Game['curveQuality']>, {context:string;bodies:string}>()
  private curveProofBodies = new WeakMap<SigilDoc,number>()
  private nextCurveProofBody=0
  /** Immutable body identities protect export freshness without retaining old
   * documents or state owners. Persisted adoption still checks actual contents. */
  private curveProofBodyKey(doc:SigilDoc):string {
    const identity=(body:SigilDoc|undefined)=>{
      if(!body)return 0
      let id=this.curveProofBodies.get(body)
      if(id===undefined){id=++this.nextCurveProofBody;this.curveProofBodies.set(body,id)}
      return id
    }
    return JSON.stringify([identity(doc),Object.entries(this.cacheReferences(doc)).map(([id,body])=>[id,identity(body)])])
  }
  private curveBenchmarkWeight = 0
  curveScoreKey(id: string): string {
    const d = this.state.designs[id]
    return `${d.rev}|${this.referencedDesignKey(d.doc)}`
  }
  pendingCurveScores(): CurveScoreRequest[] {
    const live = new Set(this.state.designOrder)
    for (const id of this.curveScores.keys()) if (!live.has(id)) this.curveScores.delete(id)
    return this.state.designOrder.filter(id => this.designReady(id) && this.documentAvailable(this.state.designs[id].doc)).flatMap(id => {
      const key = this.curveScoreKey(id)
      return this.curveScores.get(id)?.key === key ? [] : [{ id, key }]
    })
  }
  rememberCurveScore(result: CurveScoreResult): boolean {
    if (!this.state.designs[result.id] || this.curveScoreKey(result.id) !== result.key || !Number.isFinite(result.q) || result.q < 0) return false
    if (result.quality && (![result.quality.contribution, result.quality.share, result.quality.total].every(n => Number.isFinite(n) && n >= 0)
      || typeof result.quality.eligible !== 'boolean' || result.q !== (result.quality.eligible ? result.quality.contribution : 0))) return false
    this.curveScores.set(result.id, { key: result.key, q: result.q }); this.curveKey = ''
    if (result.quality) this.keepCurveQuality(this.state.designs[result.id].doc, result.quality)
    return true
  }
  curveScoreSnapshot(): CurveScoreResult[] {
    return this.state.designOrder.flatMap(id => {
      const row = this.curveScores.get(id)
      return row && this.state.designs[id] && row.key === this.curveScoreKey(id) ? [{ id, ...row }] : []
    })
  }
  /** Persist only completed fixed benchmarks with their actual source bodies.
   * Revision-only scalar keys are not sufficient across save owners. */
  curveProofCacheEntries(): CurveProofCacheEntry[] {
    const context=this.economicContextKey()
    return this.curveScoreSnapshot().flatMap(row=>{
      const doc=this.state.designs[row.id].doc
      if(!doc.shapes.some(s=>['arc','curve'].includes(R.primitives.get(s.prim)?.family??'')))return []
      const quality=this.curveBenchmarks.get(this.curveQualityKey(doc))
      const source=quality&&this.curveProofContexts.get(quality)
      return quality && [row.q,quality.contribution,quality.share,quality.total].every(n=>Number.isFinite(n)&&n>=0)
        && row.q===(quality.eligible?quality.contribution:0)
        && source?.context===context && source.bodies===this.curveProofBodyKey(doc)
        && this.designReady(row.id) && this.documentAvailable(doc)
        ? [{...row,context,doc,references:this.cacheReferences(doc),quality:{...quality}}] : []
    })
  }
  rememberCurveProof(row:CurveProofCacheEntry):boolean {
    if(!row.quality || row.context!==this.economicContextKey() || !this.designReady(row.id)
      || !this.state.designs[row.id] || !this.documentAvailable(this.state.designs[row.id].doc)
      || !this.cacheBodyMatches(row))return false
    return this.rememberCurveScore(row)
  }
  private referenceKeysVersion = ''
  private referenceKeysOwner?: GameState
  private referenceKeysLibrary?: GameState['designs']
  private referenceKeys = new Map<string, string>()
  private savedReferenceKeys = new WeakMap<SigilDoc, { id: string; rev: number; version: string; key: string }>()
  /** Scalar quality caches depend on referenced children, rather than unrelated library edits. */
  referencedDesignKey(doc: SigilDoc): string {
    const version = this.designsKey()
    if (version !== this.referenceKeysVersion || this.referenceKeysOwner !== this.state || this.referenceKeysLibrary !== this.state.designs) {
      this.referenceKeys.clear(); this.referenceKeysVersion = version
      this.savedReferenceKeys = new WeakMap()
      this.referenceKeysOwner = this.state; this.referenceKeysLibrary = this.state.designs
    }
    // Saved bodies follow the immutable-document/revision contract. Repeated
    // UI readiness and cache checks must not rescan thousands of saved shapes.
    // Drafts still read their current roots, even when edited in place.
    const cached = this.savedReferenceKeys.get(doc)
    const id = cached?.id ?? Object.keys(this.state.designs).find(id => this.state.designs[id].doc === doc)
    const saved = id && this.state.designs[id]?.doc === doc ? this.state.designs[id] : undefined
    if (saved && cached?.rev === saved.rev && cached.version === version) return cached.key
    const remember = (key: string) => {
      if (saved) this.savedReferenceKeys.set(doc, { id: saved.id, rev: saved.rev, version, key })
      return key
    }
    // Read the draft's current references: callers may edit it without saving.
    // Once those roots and the library revisions agree, their transitive closure
    // is identical for every placement, analysis and preview in this revision.
    const roots = [...new Set([...spatialDependencies(doc).map(did=>`d${did}`),...doc.shapes.flatMap(shape => {
      const nested = !shape.guide && R.primitives.get(shape.prim)?.nested?.(shape.p)
      return nested ? [`d${nested.did}`] : []
    })])].sort()
    const rootKey = roots.join(',')
    const hit = this.referenceKeys.get(rootKey)
    if (hit !== undefined) return remember(hit)
    const seen = new Set<string>()
    const revisions: string[] = []
    const visit = (d: SigilDoc) => {
      for (const did of spatialDependencies(d)) {
        const id=`d${did}`;if(seen.has(id))continue;seen.add(id)
        const child=this.state.designs[id]
        revisions.push(`${id}:${child?.rev??'missing'}${child?.unresolved?':unsolved':''}`)
        if(child)visit(child.doc)
      }
      for (const shape of d.shapes) {
        const nested = !shape.guide && R.primitives.get(shape.prim)?.nested?.(shape.p)
        if (!nested) continue
        const id = `d${nested.did}`
        if (seen.has(id)) continue
        seen.add(id)
        const child = this.state.designs[id]
        revisions.push(`${id}:${child?.rev ?? 'missing'}${child?.unresolved ? ':unsolved' : ''}`)
        if (child) visit(child.doc)
      }
    }
    visit(doc)
    const key = revisions.sort().join(',')
    this.referenceKeys.set(rootKey, key)
    if (this.referenceKeys.size > 1024) this.referenceKeys.delete(this.referenceKeys.keys().next().value!)
    return remember(key)
  }
  /** Fixed benchmark used by unity; independent of workshop upgrades and inscription. */
  private curveQualityKey(doc: SigilDoc): string {
    return `${JSON.stringify({ shapes: doc.shapes, nextSeq: doc.nextSeq })}|${this.referencedDesignKey(doc)}`
  }
  peekCurveQuality(doc: SigilDoc): ReturnType<Game['curveQuality']> | undefined {
    if (!doc.shapes.some(s => ['arc', 'curve'].includes(R.primitives.get(s.prim)?.family ?? '')))
      return { contribution: 0, share: 0, total: 0, eligible: false }
    const row = this.curveBenchmarks.get(this.curveQualityKey(doc))
    return row && { ...row }
  }
  private keepCurveQuality(doc: SigilDoc, quality: ReturnType<Game['curveQuality']>): void {
    const key = this.curveQualityKey(doc)
    if (key.length * 2 > 4_000_000) return
    if (!this.curveBenchmarks.has(key)) this.curveBenchmarkWeight += key.length * 2
    const proof={...quality}
    this.curveProofContexts.set(proof,{context:this.economicContextKey(),bodies:this.curveProofBodyKey(doc)})
    this.curveBenchmarks.delete(key); this.curveBenchmarks.set(key, proof)
    while (this.curveBenchmarks.size > 256 || this.curveBenchmarkWeight > 4_000_000) {
      const first = this.curveBenchmarks.keys().next().value!
      this.curveBenchmarkWeight -= first.length * 2; this.curveBenchmarks.delete(first)
    }
  }
  curveQuality(doc: SigilDoc): { contribution: number; share: number; total: number; eligible: boolean } {
    const plain = { ...doc, shapes: doc.shapes.filter(s => !['arc', 'curve'].includes(R.primitives.get(s.prim)?.family ?? '')) }
    if (plain.shapes.length === doc.shapes.length) return { contribution: 0, share: 0, total: 0, eligible: false }
    const key = this.curveQualityKey(doc)
    const cached = this.curveBenchmarks.get(key)
    if (cached) { this.curveBenchmarks.delete(key); this.curveBenchmarks.set(key, cached); return { ...cached } }
    const ctx = this.trialCtx({ capacity: 80 } as TrialDef)
    const a = analyze(doc, ctx, { namedFilter: () => false })
    const hasRule = a.kind === 'generator' && a.cores.some(c => c.muls.some(h => ['st.stream', 'st.width', 'st.petal', 'st.lock', 'st.growth'].includes(h.rule)))
    const contribution = Math.max(0, a.total - analyze(plain, ctx, { namedFilter: () => false }).total)
    const share = a.total > 0 ? contribution / a.total : 0
    const quality = { contribution, share, total: a.total, eligible: hasRule && share >= 0.2 }
    this.keepCurveQuality(doc, quality)
    return { ...quality }
  }
  bestCurveP(): number {
    const key = `${this.designsKey()}|${this.state.ward}|${this.state.research.join(',')}`
    if (key === this.curveKey) return this.curveP
    let best = 0
    for (const id of this.state.designOrder) {
      if (!this.designReady(id)) continue
      const doc = this.state.designs[id].doc
      if (!this.documentAvailable(doc)) continue
      const revision = this.curveScoreKey(id)
      const cached = this.curveScores.get(id)
      if (cached?.key === revision) { best = Math.max(best, cached.q); continue }
      const quality = this.curveQuality(doc)
      const q = quality.eligible ? quality.contribution : 0
      this.curveScores.set(id, { key: revision, q }); best = Math.max(best, q)
    }
    this.curveKey = key; this.curveP = best
    return best
  }
  unityDesignOk(): boolean {
    const need = R.stats.has('unity.designP') ? this.stats.get('unity.designP') : 0
    return this.bestCurveP() >= need
  }
  unify(): Decimal {
    if (!this.canUnify()) return new Decimal(0)
    const layer = R.prestige.must('unity')
    const gain = this.settlePrestige('unity')
    this.state.life.unities++
    layer.apply(this.state, this.stats)
    this.applyCurioFloors()
    this.invalidate('stats')
    this.state.res.mana = new Decimal(this.stats.get('start.mana'))
    this.bus.emit('unity', { gain })
    return gain
  }
  // ── Ward tiers ──────────────────────────────────────────────
  nextWardTier() {
    return R.wardTiers.all().find(w => w.tier === this.state.ward + 1)
  }

  static wardRequirementHooks: ((g: Game, nextTier: number) => WardRequirement[])[] = []
  wardRequirements(): WardRequirement[] {
    const next = this.nextWardTier()
    return next ? [...next.requirements(this), ...Game.wardRequirementHooks.flatMap(fn => fn(this, next.tier))] : []
  }

  canAdvanceWard(): boolean {
    const w = this.nextWardTier()
    if (!w) return false
    const cost = Object.fromEntries(Object.entries(w.cost).map(([k, v]) => [k, new Decimal(v)]))
    return this.wardRequirements().every(r => r.ok) && this.canAfford(cost)
  }

  advanceWard(): boolean {
    const w = this.nextWardTier()
    if (!w || !this.canAdvanceWard()) return false
    this.pay(Object.fromEntries(Object.entries(w.cost).map(([k, v]) => [k, new Decimal(v)])))
    this.state.ward = w.tier
    this.invalidate('stats')
    this.bus.emit('ward:advance', { tier: w.tier })
    return true
  }

  /** Best quality P among saved designs of a kind, under the current context. */
  private qualityScores = new Map<string, { key: string; kind: SigilAnalysis['kind']; p: number }>()
  rememberDesignQuality(id: string, key: string, kind: SigilAnalysis['kind'], p: number): boolean {
    if (this.savedAnalysisKey(id) !== key || !Number.isFinite(p) || p < 0) return false
    this.qualityScores.set(id, { key, kind, p }); return true
  }
  designQuality(id: string): number {
    const d = this.state.designs[id]
    if (!d || !this.designReady(id)) return 0
    this.ctx()
    const key = `${d.rev}|${this._ctxKey}|${this.referencedDesignKey(d.doc)}`
    let row = this.qualityScores.get(id)
    if (row?.key !== key) {
      const a = this.analysisFor(id)
      if (!a) return 0
      row = { key, kind: a.kind, p: designP(a) }
      this.qualityScores.set(id, row)
    }
    return row.kind === 'generator' ? row.p : 0
  }
  bestDesignP(kind: 'generator' | 'amplifier' = 'generator', filter?: (doc: SigilDoc) => boolean): number {
    this.ctx()
    let best = 0
    for (const id of this.state.designOrder) {
      const d = this.state.designs[id]
      if (!this.designReady(id)) continue
      if (filter && !filter(d.doc)) continue
      const key = `${d.rev}|${this._ctxKey}|${this.referencedDesignKey(d.doc)}`
      const cached = this.qualityScores.get(id)
      if (cached?.key === key) { if (cached.kind === kind) best = Math.max(best, cached.p); continue }
      const a = this.analysisFor(id)
      if (a) {
        this.qualityScores.set(id, { key, kind: a.kind, p: designP(a) })
        if (a.kind === kind) best = Math.max(best, designP(a))
      }
    }
    return best
  }

  /** Chapter ability: a real local frame interacting with imported cores. */
  private nestedScores = new Map<string, { key: string; p: number }>()
  bestNestedP(): number {
    this.ctx()
    let best = 0
    for (const id of this.state.designOrder) {
      const d = this.state.designs[id]
      if (!this.designReady(id) || !d.doc.shapes.some(s => s.prim === 'sub')) continue
      const key = `${d.rev}|${this._ctxKey}|${this.referencedDesignKey(d.doc)}`
      const cached = this.nestedScores.get(id)
      if (cached?.key === key) { best = Math.max(best, cached.p); continue }
      this.nestedScores.set(id, { key, p: 0 })
      const a = this.analysisFor(id)
      if (!a || a.kind !== 'generator') continue
      const sub = a.cores.filter(c => c.core.kind === 'sub')
      const local = a.cores.filter(c => c.core.kind !== 'sub' && c.core.kind !== 'derived')
      if (!local.length || !sub.some(c => c.muls.some(m => ['st.nest', 'st.harmony'].includes(m.rule)))) continue
      const imported = sub.reduce((n,c) => n+c.value,0), total = a.cores.reduce((n,c) => n+c.value,0)
      if (imported >= total * 0.1) {
        this.nestedScores.set(id, { key, p: a.total }); best = Math.max(best, a.total)
      }
    }
    return best
  }

  // ── Trials ──────────────────────────────────────────────────
  trialOpen(id: string): boolean {
    const t = R.trials.get(id)
    return !!t && this.state.ward >= t.tier && (!t.requiresFlag || !!this.state.flags[t.requiresFlag])
      && (t.requires ?? []).every(id => this.hasResearch(id))
  }

  /** Analysis context under a trial's constraints. */
  trialCtx(t: TrialDef): AnalyzeContext {
    if (t.processing) return processingTrialContext(t)
    // Fixed geometric benchmark, including recursive exports. Economy rewards never feed records.
    const base: AnalyzeContext = { capacity: t.capacity ?? 30, precision: 0.03,
      symCap: 24, junctionCap: 40, wardTier: 6,
      ruleState: () => 'mastered', tune: (_k, f) => f,
      subIdentity: did => this.subIdentity(did), subSymmetry: did => this.subIdentityRotationOrder(did) }
    const resolve = (depth: number, stack: string[]): NonNullable<AnalyzeContext['sub']> => did => {
      const id = `d${did}`, d = this.state.designs[id]
      if (!d || !this.designReady(id) || stack.includes(id) || depth > 3) return null
      const refs = this.referencedDesignKey(d.doc)
      const key = JSON.stringify([base.capacity, depth, this.blockedSubAncestors(refs, stack), id, d.rev, refs])
      if (this.trialSubMemo.has(key)) {
        const hit = this.trialSubMemo.get(key)!
        this.trialSubMemo.delete(key); this.trialSubMemo.set(key, hit); return hit
      }
      const a = analyze(d.doc, { ...base, sub: resolve(depth + 1, [...stack, id]) }, { namedFilter: () => false })
      const info = subInfoFromAnalysis(a); this.keepSubInfo(this.trialSubMemo, key, info); return info
    }
    return { ...base, sub: resolve(1, []) }
  }

  /** Checks a design against a trial and scores it. */
  trialCheck(id: string, doc: SigilDoc, options?: { scoreOnly?: boolean }): { a: SigilAnalysis; score: number; issues: { key: string; params?: Record<string, number> }[]; processing?: ProcessingTrialResult } | undefined {
    const t = R.trials.get(id)
    if (!t) return undefined
    if (t.kind !== 'generator') doc = withPurpose(doc, t.kind)
    const processing = t.processing ? checkProcessingTrial(doc, t) : undefined
    const previewDoc = processing?.issues.some(i => i.key === 'trial.issue.ink')
      ? { ...doc, shapes: doc.shapes.map(s => s.ink && !validInkBands(s.ink) ? { ...s, ink: undefined } : s) } : doc
    const a = analyze(previewDoc, this.trialCtx(t), options?.scoreOnly ? { namedFilter: () => false } : undefined)
    const issues: { key: string; params?: Record<string, number> }[] = []
    if (!this.documentAvailable(doc)) issues.push({ key: 'trial.issue.locked' })
    const shapes = doc.shapes.filter(s => !s.guide)
    if (t.prims && shapes.some(s => !t.prims!.includes(s.prim))) issues.push({ key: 'trial.issue.prims' })
    if (t.maxShapes !== undefined && shapes.length > t.maxShapes) issues.push({ key: 'trial.issue.shapes', params: { n: t.maxShapes } })
    const primCores = a.cores.filter(c => c.core.kind !== 'derived').length
    if (t.cores !== undefined && primCores !== t.cores) issues.push({ key: 'trial.issue.cores', params: { n: t.cores } })
    if (a.kind !== t.kind) issues.push({ key: `trial.issue.${t.kind}` })
    if (processing) for (const issue of processing.issues) if (!issues.some(i => i.key === issue.key)) issues.push(issue)
    const score = issues.length ? 0 : processing?.score ?? designP(a)
    return { a, score, issues, ...(processing ? { processing } : {}) }
  }

  /** Records a trial result; returns true when it beats the previous record. */
  private trialScores = new WeakMap<SigilDoc, Map<string, { key: string; score: number }>>()
  private fixedTrialScores = new Map<string,number>()
  private documentAvailable(doc: SigilDoc): boolean {
    if(isSpatial(doc))return this.hasResearch('r.dimension.entry')&&this.geometryAnalysis(doc).spatial?.complete===true
    const checked = new Map<number, boolean>()
    const available = (d: SigilDoc, seen: Set<number>): boolean => d.shapes.filter(s => !s.guide).every(s => {
      if (!this.isUnlocked('prim', s.prim)) return false
      if (s.prim !== 'sub') return true
      if (seen.has(s.p.did)) return false
      if (checked.has(s.p.did)) return checked.get(s.p.did)!
      const child = this.state.designs[`d${s.p.did}`]
      const ok = !!child && available(child.doc, new Set([...seen, s.p.did]))
      checked.set(s.p.did, ok)
      return ok
    })
    return available(doc, new Set())
  }
  /** Archived works retain geometry, never their former tool permissions. */
  designToolsAvailable(doc:SigilDoc):boolean {
    const seen=new Set<number>(),cap=spatialCapabilities(this.ctx()),level=cap.level
    const visit=(body:SigilDoc):boolean=>{
      if(isSpatial(body)){if(!level||spatialPermissionIssues(body,spatialCapabilities(this.ctx())).size)return false;return body.spatial.objects.filter(o=>!o.guide).every(o=>{if(o.kind!=='reference'&&o.kind!=='planar')return true;return child(o.p.did)})}
      return body.shapes.filter(s=>!s.guide).every(s=>this.isUnlocked('prim',s.prim)&&(s.prim!=='sub'||child(s.p.did)))
    }
    const child=(did:number):boolean=>{if(seen.has(did))return true;seen.add(did);const d=this.state.designs[`d${did}`];return !!d&&visit(d.doc)}
    return visit(doc)
  }
  submitTrial(id: string, doc: SigilDoc): boolean {
    if (!this.trialOpen(id)) return false
    const t = R.trials.must(id), shapes = doc.shapes.filter(s => !s.guide)
    // These violations are independent of analysis. Keep trialCheck's full diagnostic result.
    if (t.prims && shapes.some(s => !t.prims!.includes(s.prim)) || t.maxShapes !== undefined && shapes.length > t.maxShapes) return false
    if (!this.documentAvailable(doc)) return false
    const key = `${JSON.stringify(doc)}|${this.referencedDesignKey(doc)}`
    let rows = this.trialScores.get(doc)
    if (!rows) { rows = new Map(); this.trialScores.set(doc, rows) }
    let cached = rows.get(id)
    if (!cached || cached.key !== key) {
      const fixedKey=`${id}|${key}`, previous=this.fixedTrialScores.get(fixedKey)
      const score=previous??this.trialCheck(id,doc,{ scoreOnly: true })?.score??0
      cached = { key, score }
      this.fixedTrialScores.set(fixedKey,score)
      if(this.fixedTrialScores.size>2048)this.fixedTrialScores.delete(this.fixedTrialScores.keys().next().value!)
      rows.set(id, cached)
    }
    const score = cached.score
    if (!(score > 0)) return false
    const prev = this.state.trials[id] ?? 0
    if (score <= prev * (1 + 1e-9)) return false
    this.state.trials[id] = score
    this.invalidate('stats')
    this.recordAction('trial', { id, score, prev, doc })
    this.bus.emit('trial:record', { id, score, prev })
    return true
  }

  /** Reward multiplier of a trial record: 1 + coef · log2(1 + best / ref). */
  trialReward(id: string, score = this.state.trials[id] ?? 0): number {
    const t = R.trials.get(id)
    if (!t || !(score > 0)) return 1
    return Math.min(t.reward.cap ?? 3, 1 + t.reward.coef * Math.log2(1 + score / t.ref))
  }

  // ── Designs ─────────────────────────────────────────────────
  private uid(prefix: string): string {
    let id: string
    do { id = `${prefix}${this.state.nextId++}` } while (this.state.designs[id] || this.state.designFolders.some(f => f.id === id))
    return id
  }

  private availableFolderName(name: string, except?: string): string {
    const base = name.trim().slice(0, 24) || '新文件夹'
    let candidate = base, suffix = 2
    while (this.state.designFolders.some(f => f.id !== except && f.name === candidate)) {
      const tail = ` (${suffix++})`
      candidate = base.slice(0, 24 - tail.length) + tail
    }
    return candidate
  }

  createDesignFolder(name: string): string {
    const id = this.uid('f')
    this.state.designFolders.push({ id, name: this.availableFolderName(name) })
    this.invalidate('flow')
    return id
  }

  renameDesignFolder(id: string, name: string): void {
    const folder = this.state.designFolders.find(f => f.id === id)
    if (folder && name.trim()) { folder.name = this.availableFolderName(name, id); this.invalidate('flow') }
  }

  moveDesign(id: string, folderId?: string): void {
    const d = this.state.designs[id]
    if (!d || folderId && !this.state.designFolders.some(f => f.id === folderId)) return
    d.folderId = folderId
    this.invalidate('flow')
  }

  deleteDesignFolder(id: string): void {
    for (const d of Object.values(this.state.designs)) if (d.folderId === id) delete d.folderId
    this.state.designFolders = this.state.designFolders.filter(f => f.id !== id)
    this.invalidate('flow')
  }

  private preparedImportCurrent(prepared: PreparedDesignImport): boolean {
    return prepared.context === this.geometryContextKey() && prepared.economy === this.economicContextKey()
      && prepared.research === this.state.research.join(',') && prepared.version === this.designsKey() && prepared.nextId === this.state.nextId
  }

  /** Allocate every ID and rewrite every reference before publishing the imported graph. */
  importDesignBundle(raw: DesignPackage, prepared?: PreparedDesignImport): { roots: string[]; folderId?: string; count: number } {
    const bundle = validateDesignPackage(raw)
    bundle.designs = bundle.designs.map(d => ({ ...d, doc: cleanInkDoc(d.doc) }))
    if (prepared && (!this.preparedImportCurrent(prepared)
      || prepared.analyses.length !== bundle.designs.length
      || bundle.designs.some(d => prepared.analyses.filter(row => row.source === d.id).length !== 1)))
      throw new Error('Stale prepared design import')
    const painting: SigilDoc = { shapes: bundle.designs.flatMap(d => d.doc.shapes.map(s => ({ ...s, id: `${d.id}:${s.id}` }))), nextSeq: 1 }
    if (!this.payInkEdit({ shapes: [], nextSeq: 1 }, painting)) throw new Error('ink.insufficient')
    let nextId = this.state.nextId
    const ids = new Map<number, string>()
    for (const d of bundle.designs) {
      let id: string
      do { id = `d${nextId++}` } while (this.state.designs[id])
      ids.set(d.id, id)
    }
    const docs = bundle.designs.map(d => ({ ...d, doc: remapDocument(d.doc, did => Number(ids.get(did)!.slice(1))) }))
    const rootSet = new Set(bundle.roots)
    let folderId: string | undefined
    this.actionBatch(() => {
      this.state.nextId = nextId
      if (bundle.kind === 'folder' || docs.length > 1) folderId = this.createDesignFolder(bundle.name)
      const dependencyFolder = docs.some(d => !rootSet.has(d.id)) ? this.createDesignFolder(`${bundle.name.slice(0, 19)} · 子阵`) : undefined
      const now = Date.now()
      for (const d of docs) {
        const id = ids.get(d.id)!
        this.state.designs[id] = { id, name: d.name, doc: d.doc, folderId: rootSet.has(d.id) ? folderId : dependencyFolder,
          rev: 1, history: [], created: now, updated: now }
        this.state.designOrder.push(id)
        this.state.life.designsSaved++
        this.recordAction('design-create', { id, name: d.name, revision: 1, doc: d.doc })
      }
      if (prepared) {
        const version = this.designsKey(), ctx = this.ctx()
        for (const row of prepared.analyses) {
          const id = ids.get(row.source)!
          this.rememberAnalysis(id, this.state.designs[id].doc, row.analysis, ctx, version, prepared.context)
        }
        for (const row of prepared.curves) this.rememberCurveScore(row)
      }
      this.invalidate('flow')
      for (const d of docs) this.bus.emit('design:saved', { id: ids.get(d.id)!, created: true })
    })
    return { roots: bundle.roots.map(id => ids.get(id)!), folderId, count: docs.length }
  }

  createDesign(name: string, doc: SigilDoc, prepared?: PreparedDesignImport, unresolved = false): string {
    if(!validDimensionReferences(doc,did=>this.state.designs[`d${did}`]?.doc,this.state.nextId))throw new Error('spatial.issue.reference')
    if (prepared && (!this.preparedImportCurrent(prepared) || prepared.analyses.length !== 1 || prepared.analyses[0].source !== 1))
      throw new Error('Stale prepared design import')
    if (!validDocumentPaint(doc)) throw new Error('paint.invalid')
    if (!doc.shapes.every(s => !s.ink || validInkBands(s.ink))) throw new Error('ink.invalid')
    doc = cleanInkDoc(doc)
    if (!this.payInkEdit({ shapes: [], nextSeq: 1 }, doc)) throw new Error('ink.insufficient')
    const preview = this.draftAnalysis(doc)
    const id = this.uid('d')
    const now = Date.now()
    this.state.designs[id] = { id, name, doc: clone(doc), rev: 1, history: [], created: now, updated: now, ...(unresolved ? { unresolved: true } : {}) }
    this.state.designOrder.push(id)
    this.state.life.designsSaved++
    this.recordAction('design-create', { id, name, revision: 1, doc: this.state.designs[id].doc })
    if (prepared) {
      this.rememberAnalysis(id, this.state.designs[id].doc, prepared.analyses[0].analysis, this.ctx(), this.designsKey(), prepared.context)
      for (const row of prepared.curves) this.rememberCurveScore(row)
    }
    this.invalidate('flow')
    if (!unresolved && !prepared && preview && !this.referencedDesignKey(doc).split(',').some(k => k.startsWith(`${id}:`))) {
      this.rememberAnalysis(id, doc, preview, this.ctx(), this.designsKey())
      if (preview.curveQuality) this.rememberCurveScore({ id, key: this.curveScoreKey(id), q: preview.curveQuality.eligible ? preview.curveQuality.contribution : 0 })
    }
    this.bus.emit('design:saved', { id, created: true })
    return id
  }

  saveDesign(id: string, doc: SigilDoc, name?: string, unresolved = false): boolean {
    if(!validDimensionReferences(doc,did=>this.state.designs[`d${did}`]?.doc,Number(id.slice(1))))return false
    if (!validDocumentPaint(doc)) return false
    if (!doc.shapes.every(s => !s.ink || validInkBands(s.ink))) return false
    doc = cleanInkDoc(doc)
    const d = this.state.designs[id]
    if (!d || !this.payInkEdit(d.doc, doc)) return false
    if(isSpatial(d.doc)!==isSpatial(doc)&&Object.values(this.state.designs).some(parent=>parent.id!==id&&!validDimensionReferences(parent.doc,did=>`d${did}`===id?doc:this.state.designs[`d${did}`]?.doc,Number(parent.id.slice(1)),true)))return false
    const preview = this.draftAnalysis(doc, id)
    const changed = !sameDoc(d.doc, doc)
    this.dropAnalysis(id)
    d.history.unshift({ rev: d.rev, doc: d.doc, at: d.updated })
    d.history = d.history.slice(0, 10)
    d.doc = clone(doc)
    if (unresolved) d.unresolved = true
    else delete d.unresolved
    d.rev++
    d.updated = Date.now()
    if (name) d.name = name
    this.state.life.designsSaved++
    if (changed) this.recordAction('design-save', { id, name: d.name, revision: d.rev, doc: d.doc })
    this.invalidate('flow')
    if (!unresolved && preview && !this.referencedDesignKey(doc).split(',').some(k => k.startsWith(`${id}:`))) {
      this.rememberAnalysis(id, doc, preview, this.ctx(), this.designsKey())
      if (preview.curveQuality) this.rememberCurveScore({ id, key: this.curveScoreKey(id), q: preview.curveQuality.eligible ? preview.curveQuality.contribution : 0 })
    }
    this.holdUnsolvedCards()
    if(!unresolved)this.resumeSolvedInstances()
    this.pruneLinks()
    this.blueprintChanged()
    this.bus.emit('design:saved', { id, created: false })
    return true
  }

  inkEditBill(_before: SigilDoc, _after: SigilDoc): Record<string, number> { return {} }
  private payInkEdit(_before: SigilDoc, after: SigilDoc): boolean { return after.shapes.every(s=>!s.ink||validInkBands(s.ink)) }

  renameDesign(id: string, name: string): void {
    const d = this.state.designs[id]
    if (d && name.trim()) { d.name = name.trim(); this.invalidate('flow') }
  }

  deleteDesign(id: string): boolean {
    if (!this.state.designs[id] || !this.payInkEdit(this.state.designs[id].doc, { shapes: [], nextSeq: 1 })) return false
    this.actionBatch(() => {
      const name = this.state.designs[id].name
      this.dropAnalysis(id)
      this.curveScores.delete(id); this.qualityScores.delete(id); this.nestedScores.delete(id)
      delete this.state.designs[id]
      this.state.designOrder = this.state.designOrder.filter(x => x !== id)
      this.removeNodes(this.state.blueprint.nodes.filter(n => n.type === 'sigil' && n.design === id).map(n => n.id))
      for (const node of this.state.blueprint.nodes) if (node.design === id) delete node.design
      this.invalidate('flow')
      this.recordAction('design-delete', { id, name })
    })
    return true
  }

  instancesOf(id: string): number {
    return this.state.blueprint.nodes.filter(n => n.design === id).length
  }

  // ── Blueprint ───────────────────────────────────────────────
  isGeneratorNode(node: BPNode): boolean {
    return node.type === 'sigil' && !!node.design && (isSpatial(this.state.designs[node.design]?.doc) || this.productionShape(node.design)?.kind === 'generator')
  }

  /** The switch belongs to the instance. Amplifiers keep their existing behavior. */
  generatorEnabled(node: BPNode): boolean {
    if (node.type === 'sigil' && (node.cfg?.solveHeld === 1 || node.design && !this.designReady(node.design))) return false
    return node.cfg?.disabled !== 1 || !this.isGeneratorNode(node)
  }

  /** Shared by slot allocation, production, ley geometry and supply validation. */
  private nodeUsesSlot(node: BPNode): boolean {
    return !!R.nodes.get(node.type)?.usesSlot && this.generatorEnabled(node)
  }

  slotsUsed(blueprint = this.state.blueprint): number {
    return blueprint.nodes.filter(n => this.nodeUsesSlot(n)).length
  }

  slotsMax(): number {
    return Math.floor(this.stats.get('slots'))
  }

  canAddNode(type: string, design?: string): boolean {
    if (design && this.productionShape(design)?.kind==='processing') {
      if (type==='sigil') return false
      if (['ink-dyer','ink-mixer'].includes(type) && (!this.hasResearch('r.ink.processing')||!this.designReady(design))) return false
    } else if (design && ['ink-dyer','ink-mixer'].includes(type)) return false
    if (['ink-source','world-source','world-core'].includes(type) && this.state.blueprint.nodes.some(n => n.type === type)) return false
    const t = R.nodes.get(type)
    if (!t || !this.isUnlocked('node', type)) return false
    return !t.usesSlot || this.slotsUsed() < this.slotsMax()
      || type === 'sigil' && !!design && (!this.designReady(design) || this.productionShape(design)?.kind === 'generator')
  }

  /** Place a processing drawing in an apparatus, using its geometric kind. */
  designNodeType(id:string):string { return this.productionShape(id)?.kind==='processing'?'ink-dyer':'sigil' }

  /** Validate against the graph with the old node's slot and uniqueness claim released. */
  private replacementNode(id:string,type:string,design?:string):BPNode|undefined {
    const old=this.state.blueprint.nodes.find(n=>n.id===id),def=R.nodes.get(type)
    if(!old||!def||!this.isUnlocked('node',type)||old.type===type&&old.design===design)return
    if(design&&(!this.state.designs[design]||!['sigil','ink-dyer','ink-mixer'].includes(type)))return
    if(type==='sigil'&&!design)return
    const shape=design?this.productionShape(design):undefined
    if(design&&(type==='sigil'?shape?.kind==='processing':shape?.kind!=='processing'||!this.hasResearch('r.ink.processing')||!this.designReady(design)))return
    if(['ink-source','world-source','world-core'].includes(type)&&this.state.blueprint.nodes.some(n=>n.id!==id&&n.type===type))return
    let cfg=old.type===type?{...old.cfg}:{}
    if(old.design!==design) {
      delete cfg.solveHeld;delete cfg.resumeAfterSolve
      if(['ink-dyer','ink-mixer'].includes(type))cfg.queued=0
    }
    if(type==='merger')cfg={separate:1,...cfg}
    if(type==='world-core')cfg={externalOpen:1,...cfg}
    if(type==='sigil'&&shape?.kind==='amplifier')cfg={separate:1,...cfg}
    if(type==='sigil'&&design&&!this.designReady(design))cfg={...cfg,disabled:1,solveHeld:1}
    let next:BPNode={id,type,x:old.x,y:old.y,...(design?{design}:{}),...(Object.keys(cfg).length?{cfg}:{})}
    const used=this.slotsUsed({nodes:this.state.blueprint.nodes.filter(n=>n.id!==id),links:[]})
    if(this.nodeUsesSlot(next)&&used>=this.slotsMax()) {
      // As with ordinary placement, a generator may be staged while switched off.
      if(!this.isGeneratorNode(next))return
      next={...next,cfg:{...next.cfg,disabled:1}}
    }
    return next
  }

  canReplaceNode(id:string,type:string,design?:string):boolean {return !!this.replacementNode(id,type,design)}

  /** Replace atomically, preserving identity/positions and only wires with valid endpoint ports. */
  replaceNode(id:string,type:string,design?:string):{kept:number;removed:number}|null {
    const next=this.replacementNode(id,type,design)
    if(!next)return null
    const old=this.state.blueprint,w=this.state.spatialWorld
    const affected=old.links.filter(l=>l.from===id||l.to===id).length
    const points=old.nodes.filter(n=>R.nodes.get(n.type)?.usesSlot)
    this.state.ley={...this.state.ley,pos:{...this.state.ley.pos,...Object.fromEntries(points.map((n,i)=>[n.id,this.state.ley.pos[n.id]??defaultLeyPos(i,points.length)]))}}
    const spatial=next.type==='sigil'&&!!next.design&&isSpatial(this.state.designs[next.design]?.doc)
    if(w.placements.some(p=>p.node===id)&&!spatial)
      this.state.worldPlans=[...(this.state.worldPlans??[]),{name:'原空间布局',blueprint:clone(old),placements:clone(w.placements),hub:w.hub,core:w.core}]
    this.state.blueprint={nodes:old.nodes.map(n=>n.id===id?next:n),links:old.links.map(l=>({...l}))}
    this.state.spatialWorld={...w,placements:w.placements.filter(p=>p.node!==id||spatial),
      hub:type==='world-source'?id:w.hub===id?undefined:w.hub,
      core:type==='world-core'?id:w.core===id?undefined:w.core,revision:w.revision+1,run:{key:'',seconds:0}}
    this._ley=undefined;this._flow=undefined
    const ports=new Map<string,Set<string>>()
    const hasPort=(nodeId:string,port:string,dir:'in'|'out')=>{
      if(!ports.has(nodeId)) {
        const node=this.state.blueprint.nodes.find(n=>n.id===nodeId)
        ports.set(nodeId,new Set(node?(R.nodes.get(node.type)?.ports(node,this.nodeEnv(node))??[]).map(p=>`${p.dir}:${p.id}`):[]))
      }
      return ports.get(nodeId)!.has(`${dir}:${port}`)
    }
    // Identity is unchanged, so no new graph path/cycle is introduced. Leave
    // unrelated wires alone, including dormant wires from other edited drawings.
    this.state.blueprint.links=this.state.blueprint.links.filter(l=>l.from!==id&&l.to!==id||hasPort(l.from,l.fromPort,'out')&&hasPort(l.to,l.toPort,'in'))
    const kept=this.state.blueprint.links.filter(l=>l.from===id||l.to===id).length
    this.recordAction('blueprint',{blueprint:this.state.blueprint})
    this.blueprintChanged()
    return {kept,removed:affected-kept}
  }

  addNode(type: string, x: number, y: number, design?: string, cfg?: Record<string, number>): string | null {
    if (!this.canAddNode(type, design)) return null
    const id = this.uid('n')
    if (type === 'sigil' && design && !this.designReady(design)) cfg = { ...cfg, disabled: 1, solveHeld: 1 }
    if (type === 'sigil' && design && this.productionShape(design)?.kind === 'amplifier') cfg = { separate: 1, ...cfg }
    if (type === 'sigil' && design && this.productionShape(design)?.kind === 'generator' && this.slotsUsed() >= this.slotsMax()) cfg = { ...cfg, disabled: 1 }
    if(type === 'world-core')cfg={externalOpen:1,...cfg}
    if (type === 'merger') cfg = { separate: 1, ...cfg }
    if (type === 'sigil' && cfg?.disabled === 1 && design && this.productionShape(design)?.kind === 'generator') {
      // Staging an off card must not change unsaved ley positions of the live graph.
      const points = this.state.blueprint.nodes.filter(n => R.nodes.get(n.type)?.usesSlot)
      points.forEach((n, i) => { this.state.ley.pos[n.id] ??= defaultLeyPos(i, points.length) })
    }
    this.state.blueprint.nodes.push({ id, type, x, y, ...(design ? { design } : {}), ...(cfg ? { cfg } : {}) })
    if(type==='world-source'||type==='world-core')this.state.spatialWorld={...this.state.spatialWorld,[type==='world-source'?'hub':'core']:id,run:{key:'',seconds:0}}
    this.recordAction('node-add', { id, type, design, name: design ? this.state.designs[design]?.name : undefined, cfg })
    this.blueprintChanged()
    return id
  }

  /** Generators can be staged while off; the other slot users still need room. */
  canDuplicateNodes(ids: string[]): boolean {
    const src = this.state.blueprint.nodes.filter(n => ids.includes(n.id))
    return src.length > 0 && src.every(n => !['ink-source','world-source','world-core'].includes(n.type) && this.isUnlocked('node', n.type))
      && src.filter(n => this.nodeUsesSlot(n) && !this.isGeneratorNode(n)).length <= Math.max(0, this.slotsMax() - this.slotsUsed())
  }

  /** Copy a complete selected module, including its internal wires and settings. */
  duplicateNodes(ids: string[], copies = 1, offset = { x: 56, y: 56 }): string[] {
    if (!Number.isSafeInteger(copies) || copies < 1) return []
    const src = this.state.blueprint.nodes.filter(n => ids.includes(n.id))
    if (!src.length || src.some(n => ['ink-source','world-source','world-core'].includes(n.type) || !this.isUnlocked('node', n.type))) return []
    const wires = this.state.blueprint.links.filter(l => ids.includes(l.from) && ids.includes(l.to))
    const fixedSlots = src.filter(n => this.nodeUsesSlot(n) && !this.isGeneratorNode(n)).length
    const made: string[] = []
    this.actionBatch(() => {
      for (let i = 1; i <= copies; i++) {
        if (!this.canDuplicateNodes(ids)) break
        // Reserve amplifier slots even when they follow their generators in node order.
        let generatorSlots = Math.max(0, this.slotsMax() - this.slotsUsed() - fixedSlots)
        const map = new Map<string, string>()
        for (const n of src) {
          let cfg = n.cfg && { ...n.cfg }
          if (this.isGeneratorNode(n) && this.generatorEnabled(n)) {
            if (generatorSlots > 0) generatorSlots--
            else cfg = { ...cfg, disabled: 1 }
          }
          const id = this.addNode(n.type, n.x + offset.x * i, n.y + offset.y * i, n.design, cfg)
          if (id) { map.set(n.id, id); made.push(id) }
        }
        for (const l of wires) this.connect(map.get(l.from)!, l.fromPort, map.get(l.to)!, l.toPort)
      }
    })
    return made
  }

  removeNodes(ids: string[]): void {
    const set = new Set(ids)
    const bp = this.state.blueprint
    const removed = bp.nodes.filter(n => set.has(n.id)).map(n => ({ id: n.id, type: n.type, name: n.design ? this.state.designs[n.design]?.name : undefined }))
    if (!removed.length) return
    bp.nodes = bp.nodes.filter(n => !set.has(n.id))
    bp.links = bp.links.filter(l => !set.has(l.from) && !set.has(l.to))
    const w = this.state.spatialWorld
    this.state.spatialWorld = { ...w, placements: w.placements.filter(p => !set.has(p.node)), hub: set.has(w.hub ?? '') ? undefined : w.hub, core: set.has(w.core ?? '') ? undefined : w.core }
    this.recordAction('node-remove', { nodes: removed })
    this.blueprintChanged()
  }

  moveNode(id: string, x: number, y: number): void {
    const n = this.state.blueprint.nodes.find(n => n.id === id)
    if (n) { n.x = x; n.y = y }
  }

  setGeneratorEnabled(id: string, enabled: boolean): boolean {
    const n = this.state.blueprint.nodes.find(n => n.id === id)
    if (!n || (n.design && !this.designReady(n.design)) || !this.isGeneratorNode(n) && n.cfg?.solveHeld !== 1) return false
    if (this.generatorEnabled(n) === enabled) return true
    if (enabled && this.slotsUsed() >= this.slotsMax()) return false
    n.cfg = { ...n.cfg, disabled: enabled ? 0 : 1, ...(enabled && n.cfg?.solveHeld === 1 ? { solveHeld: 0 } : {}) }
    this.recordAction('node-config', { id, type: n.type, cfg: n.cfg })
    this.blueprintChanged()
    return true
  }

  setNodeCfg(id: string, cfg: Record<string, number>): void {
    const n = this.state.blueprint.nodes.find(n => n.id === id)
    if (!n) return
    if (['ink-dyer', 'ink-mixer'].includes(n.type) && cfg.color !== undefined && cfg.color !== n.cfg?.color)
      cfg = { ...cfg, queued: 0 }
    if (n.type === 'merger') {
      if (cfg.separate !== undefined) this.setMergerSeparate(id, cfg.separate === 1)
      return
    }
    if (cfg.disabled !== undefined && n.cfg?.disabled === 1 && cfg.disabled !== 1 && this.isGeneratorNode(n)
      && this.slotsUsed() >= this.slotsMax()) return
    if (Object.entries(cfg).every(([key, value]) => n.cfg?.[key] === value)) return
    n.cfg = { ...(n.cfg ?? {}), ...cfg }
    // Drop links from ports that no longer exist.
    const ports = R.nodes.get(n.type)?.ports(n, this.nodeEnv(n)) ?? []
    this.state.blueprint.links = this.state.blueprint.links.filter(l => l.from !== id || ports.some(p => p.id === l.fromPort))
    this.recordAction('node-config', { id, type: n.type, cfg: n.cfg })
    this.blueprintChanged()
  }

  /** Processing requires a geometrically qualified saved drawing.
   * Clearing restores the apparatus's original built-in processing. */
  setInkProcessingDesign(nodeId: string, designId?: string): boolean {
    const node = this.state.blueprint.nodes.find(n => n.id === nodeId)
    if (!node || !['ink-dyer', 'ink-mixer'].includes(node.type) || !this.hasResearch('r.ink.processing')) return false
    if (designId && (!this.state.designs[designId] || !this.designReady(designId))) return false
    if (designId && this.productionShape(designId)?.kind !== 'processing') return false
    if (node.design === designId) return true
    if (designId) node.design = designId; else delete node.design
    this.recordAction('node-config', { id: nodeId, type: node.type, design: designId })
    this.blueprintChanged()
    return true
  }

  /** Convert a legacy combined wire to per-element wires without changing its destination. */
  setAmplifierSeparate(id: string, separate: boolean): boolean {
    const n = this.state.blueprint.nodes.find(n => n.id === id)
    if (n?.type !== 'sigil' || !n.design || this.productionShape(n.design)?.kind !== 'amplifier') return false
    if ((n.cfg?.separate === 1) === separate) return true
    const bp = this.state.blueprint, wires = bp.links.filter(l => l.from === id)
    // Merging is lossless only with no wires, or all channels routed to one input.
    if (!separate && wires.length && (wires.length !== ELEMENTS.length || new Set(wires.map(l => `${l.to}:${l.toPort}`)).size !== 1)) return false
    const converted = separate ? wires.flatMap(l => ELEMENTS.map((e, i) => ({ ...l, id: i === 0 ? l.id : this.uid('l'), fromPort: e })))
      : wires.slice(0, 1).map(l => ({ ...l, fromPort: 'out' }))
    bp.links = [...bp.links.filter(l => l.from !== id), ...converted]
    n.cfg = { ...n.cfg, separate: separate ? 1 : 0 }
    this.recordAction('node-config', { id, type: n.type, cfg: n.cfg, links: converted })
    this.blueprintChanged()
    return true
  }

  /** Mode changes keep all deliveries, or reject merging independently routed channels. */
  setMergerSeparate(id: string, separate: boolean): boolean {
    const bp = this.state.blueprint, n = bp.nodes.find(n => n.id === id)
    if (!n || n.type !== 'merger') return false
    if ((n.cfg?.separate === 1) === separate) return true
    const ports = R.nodes.must('merger').ports({ ...n, cfg: { ...n.cfg, separate: 1 } }, this.nodeEnv(n)).filter(p => p.dir === 'out')
    const wires = bp.links.filter(l => l.from === id)
    if (!separate && wires.length && (wires.length !== ports.length || new Set(wires.map(l => l.fromPort)).size !== ports.length
      || new Set(wires.map(l => `${l.to}:${l.toPort}`)).size !== 1)) return false
    const converted = separate ? wires.flatMap(l => ports.map((p, i) => ({ ...l, id: i === 0 ? l.id : this.uid('l'), fromPort: p.id })))
      : wires.slice(0, 1).map(l => ({ ...l, fromPort: 'out' }))
    bp.links = [...bp.links.filter(l => l.from !== id), ...converted]
    n.cfg = { ...n.cfg, separate: separate ? 1 : 0 }
    this.recordAction('node-config', { id, type: n.type, cfg: n.cfg, links: converted })
    this.blueprintChanged()
    return true
  }

  canConnect(from: string, fromPort: string, to: string, toPort: string): boolean {
    const bp = this.state.blueprint
    const a = bp.nodes.find(n => n.id === from)
    const b = bp.nodes.find(n => n.id === to)
    if (!a || !b || from === to) return false
    const pa = R.nodes.get(a.type)?.ports(a, this.nodeEnv(a)).find(p => p.id === fromPort && p.dir === 'out')
    const pb = R.nodes.get(b.type)?.ports(b, this.nodeEnv(b)).find(p => p.id === toPort && p.dir === 'in')
    if (!pa || !pb) return false
    return !wouldCycle(bp, from, to)
  }

  connect(from: string, fromPort: string, to: string, toPort: string): string | null {
    if (!this.canConnect(from, fromPort, to, toPort)) return null
    const bp = this.state.blueprint
    const previous = bp.links.find(l => l.from === from && l.fromPort === fromPort)
    if (previous?.to === to && previous.toPort === toPort) return previous.id
    // One link per output port: a new link replaces the old one.
    bp.links = bp.links.filter(l => !(l.from === from && l.fromPort === fromPort))
    const id = this.uid('l')
    bp.links.push({ id, from, fromPort, to, toPort })
    this.recordAction('connect', { id, from, fromPort, to, toPort })
    this.blueprintChanged()
    return id
  }

  disconnect(linkIds: string[]): void {
    const set = new Set(linkIds)
    const removed = this.state.blueprint.links.filter(l => set.has(l.id))
    if (!removed.length) return
    this.state.blueprint.links = this.state.blueprint.links.filter(l => !set.has(l.id))
    this.recordAction('disconnect', { links: removed })
    this.blueprintChanged()
  }

  setBlueprint(bp: Blueprint, archiveWorld=true): void {
    const w=this.state.spatialWorld
    const placements=w.placements.filter(p=>bp.nodes.some(n=>n.id===p.node&&n.type==='sigil'&&n.design&&isSpatial(this.state.designs[n.design]?.doc)))
    if(archiveWorld&&(placements.length!==w.placements.length||w.core&&!bp.nodes.some(n=>n.id===w.core)||w.hub&&!bp.nodes.some(n=>n.id===w.hub))){
      if(w.placements.length)this.state.worldPlans=[...(this.state.worldPlans??[]),{name:'原空间布局',blueprint:clone(this.state.blueprint),placements:clone(w.placements),hub:w.hub,core:w.core}]
      this.state.spatialWorld={...w,placements,hub:bp.nodes.some(n=>n.id===w.hub)?w.hub:undefined,core:bp.nodes.some(n=>n.id===w.core)?w.core:undefined,revision:w.revision+1,run:{key:'',seconds:0}}
    }
    const changed = blueprintMeaning(this.state.blueprint) !== blueprintMeaning(bp)
    this.state.blueprint = clone(bp)
    this.holdUnsolvedCards()
    normalizeMergerInputs(this.state.blueprint)
    if (changed) this.recordAction('blueprint', { blueprint: this.state.blueprint })
    this.blueprintChanged()
  }

  /** Drop links whose ports disappeared (e.g. a design changed kind). */
  pruneLinks(): void {
    const bp = this.state.blueprint
    normalizeMergerInputs(bp)
    const byId = new Map(bp.nodes.map(n => [n.id, n]))
    bp.links = bp.links.filter(l => {
      const a = byId.get(l.from), b = byId.get(l.to)
      if (!a || !b) return false
      const pa = R.nodes.get(a.type)?.ports(a, this.nodeEnv(a)) ?? []
      const pb = R.nodes.get(b.type)?.ports(b, this.nodeEnv(b)) ?? []
      return pa.some(p => p.id === l.fromPort && p.dir === 'out') && pb.some(p => p.id === l.toPort && p.dir === 'in')
    })
  }

  private blueprintChanged(): void {
    let source = false
    this.state.blueprint.nodes = this.state.blueprint.nodes.filter(n => n.type !== 'ink-source' || inInkWorld(this) && !source && (source = true))
    this._flow = undefined
    // Ley multipliers belong to node ids and their generator roles. A replacement
    // blueprint can keep identical coordinates while changing those identities.
    this._ley = undefined
    this.bus.emit('blueprint:change', undefined)
    this.bus.emit('change', undefined)
  }

  // ── Discovery ───────────────────────────────────────────────
  /** Techniques whose prerequisites are learned and which are still to be learned. */
  techniquesOpen(): string[] {
    return R.techniques.all()
      .filter(t => !this.hasTechnique(t.id) && (t.requires ?? []).every(q => this.hasTechnique(q)))
      .map(t => t.id)
  }

  /** Native tools required for formal collection; recognition has no tool gate. */
  namedReady(id: string): boolean {
    const n = R.named.get(id)
    return !!n && namedProgressReady(n.progress, p => this.isUnlocked('prim', p))
  }

  namedCollected(id: string, ley = false): boolean {
    return ley ? !!this.state.flags[`ley.${id}`] : !!this.state.named[id]
  }

  namedDiscovered(id: string, ley = false): boolean {
    return this.namedCollected(id, ley) || !!(ley ? this.state.leyDiscoveries : this.state.namedDiscoveries)?.[id]
  }

  namedDiscoveryIds(ley = false): string[] {
    const definitions = ley ? R.leyNamed.all() : R.named.all()
    return definitions.filter(n => this.namedDiscovered(n.id, ley)).map(n => n.id)
  }

  namedMissingPrimitives(id: string): string[] {
    return R.named.get(id)?.progress.primitives.filter(p => !this.isUnlocked('prim', p)) ?? []
  }

  private rememberNamedDiscovery(id: string, ley = false, notify = true): boolean {
    if (!(ley ? R.leyNamed.has(id) : R.named.has(id)) || this.namedDiscovered(id, ley)) return false
    const discoveries = ley ? (this.state.leyDiscoveries ??= {}) : (this.state.namedDiscoveries ??= {})
    discoveries[id] = Math.max(1, Date.now())
    if (notify) this.bus.emit('named:discovered', { id, ley })
    return true
  }

  canCollectNamed(id: string, ley = false): boolean {
    return this.namedDiscovered(id, ley) && !this.namedCollected(id, ley)
      && (ley ? this.leyNamedReady(id) : this.namedReady(id))
  }

  /** Mark collected before settlement, so rewards see the final state and cannot repeat. */
  private finishNamedCollection(id: string, ley: boolean): void {
    if (ley) this.state.flags[`ley.${id}`] = 1
    else this.state.named[id] = Math.max(1, Date.now())
    this.invalidate('stats')
    const minor = (ley ? R.leyNamed.must(id) : R.named.must(id)).minor
    const reward = minor ? this.grantCurio(minor.reward) : undefined
    if (ley) this.bus.emit('ley:named', { id, ...(reward ? { reward } : {}) })
    else this.bus.emit('named:found', { id, ...(reward ? { reward } : {}) })
  }

  /** Once recognized, a figure can be collected for free without redrawing it. */
  collectNamed(id: string, ley = false): boolean {
    if (!this.canCollectNamed(id, ley)) return false
    this.finishNamedCollection(id, ley)
    this.recordAction('discovery', { collected: [id], ley })
    return true
  }

  /** Fixed completion price; secret entries are never sold or revealed. */
  namedPurchaseCost(id: string, ley = false): Record<string, Decimal> | undefined {
    const n = ley ? R.leyNamed.get(id) : R.named.get(id)
    if (!n || (!ley && R.named.get(id)?.hidden) || (ley && !n.minor)) return
    // Catalogue groups are not discovery gates (e.g. Lotus is already possible
    // in I). Quote from the chapter of the explicitly required native tools.
    const tier = ley ? 5 : Math.max(1, ...R.named.must(id).progress.primitives.map(p => {
      const unlock = R.primitives.must(p).unlock
      return unlock ? R.research.must(unlock).tier ?? 1 : 1
    }))
    const quote = BAL.atlasPurchase.insight[tier - 1]
    return quote ? { insight: new Decimal(n.minor ? quote.curio : quote.major) } : undefined
  }

  canPurchaseNamed(id: string, ley = false): boolean {
    const cost = this.namedPurchaseCost(id, ley)
    return !!cost && !this.namedDiscovered(id, ley)
      && (ley ? this.leyNamedReady(id) : this.namedReady(id)) && this.canAfford(cost)
  }

  /** Buying an unrecognized entry grants the same collection and one-time reward. */
  purchaseNamed(id: string, ley = false): boolean {
    if (!this.canPurchaseNamed(id, ley)) return false
    const cost = this.namedPurchaseCost(id, ley)!
    this.pay(cost)
    this.rememberNamedDiscovery(id, ley, false)
    this.finishNamedCollection(id, ley)
    this.recordAction('discovery', { purchase: id, ley, cost: { insight: cost.insight.toString() } })
    return true
  }

  /** Tool eligibility and remembered evidence both affect hint visibility. */
  namedProgressKey(): string {
    return JSON.stringify([R.named.all().filter(n => this.namedReady(n.id)).map(n => n.id), this.namedDiscoveryIds()])
  }

  /**
   * Called with live studio analyses: explore rules present in the design are discovered
   * (active at once), hand-made constructions teach techniques, named figures are recognized.
   */
  notice(a: SigilAnalysis): void {
    noticeSpatial(this, a)
    let changed = false
    const found = { rules: [] as string[], techniques: [] as string[], named: [] as string[], research: [] as string[] }
    for (const observation of a.observations ?? []) {
      const rule = R.rules.get(observation.rule)
      if (!rule) continue
      for (const research of discoveryResearchForRule(rule.id)) {
        if (this.hasResearched(research.id)) continue
        if ((this.state.rules[rule.id] ?? 'unknown') === 'unknown') {
          this.state.rules[rule.id] = 'aware'
          changed = true
        }
        if (this.researchDiscovered(research.id)) continue
        this.state.researchDiscoveries ??= []
        this.state.researchDiscoveries.push(research.id)
        found.research.push(research.id)
        this.bus.emit('research:discovered', { research: research.id, rule: rule.id })
        changed = true
      }
    }
    for (const id of a.unknown) {
      const rule = R.rules.get(id)
      if (!rule || (rule.tier ?? 1) > this.state.ward || rule.discovery !== 'explore' || this.state.rules[id] === 'mastered') continue
      this.state.rules[id] = 'mastered'
      found.rules.push(id)
      this.bus.emit('rule:mastered', { rule: id, via: 'explore' })
      changed = true
    }
    // Techniques may chain (a prerequisite learned now opens the next one in the same pass).
    for (let pass = 0; pass < 3; pass++) {
      let learned = false
      for (const id of this.techniquesOpen()) {
        if (!R.techniques.must(id).detect(a.features)) continue
        this.state.techniques.push(id)
        found.techniques.push(id)
        this.bus.emit('technique:learned', { id })
        learned = changed = true
      }
      if (!learned) break
    }
    for (const n of a.named) {
      if (!this.rememberNamedDiscovery(n.id)) continue
      found.named.push(n.id)
      changed = true
    }
    if (changed) { this.recordAction('discovery', found); this.invalidate('stats') }
  }
  /** Observations reveal descriptions; ownership still requires a star purchase. */
  noticePaint(result: PaintResult | undefined): void {
    if (!result?.complete || !this.ctx().paint) return
    let changed = false
    const found: string[] = []
    for (const line of result.lines) {
      if (line.law === 'core' || line.score < .8) continue
      const rule = 'paint.' + line.law
      if ((this.state.rules[rule] ?? 'unknown') !== 'unknown') continue
      this.state.rules[rule] = 'aware'; found.push(rule); changed = true
    }
    if (changed) { this.recordAction('discovery', { rules: found }); this.invalidate('stats'); this.bus.emit('change', undefined) }
  }

  // ── Time ────────────────────────────────────────────────────
  // ── Curios (minor named figures) ─────────────────────────────
  /** Upgrade floors earned from curios: every run starts at least at these levels. */
  curioFloors(): Record<string, number> {
    const out: Record<string, number> = {}
    const add = (m?: import('../sigil/defs').CurioInfo) => { const f = m?.reward.floor; if (f) out[f.up] = Math.max(out[f.up] ?? 0, f.lv) }
    for (const id of Object.keys(this.state.named)) add(R.named.get(id)?.minor)
    for (const d of R.leyNamed.all()) if (d.minor && this.state.flags[`ley.${d.id}`]) add(d.minor)
    return out
  }
  /** Raises visible upgrades to their curio floors; returns true when a level changed. */
  applyCurioFloors(): boolean {
    if (this.state.inkWorld) return false
    let changed = false
    for (const [id, lv] of Object.entries(this.curioFloors())) {
      const u = R.upgrades.get(id)
      if (!u || !u.visible(this.state)) continue
      const want = u.max !== undefined ? Math.min(u.max, lv) : lv
      if ((this.state.upgrades[id] ?? 0) < want) { this.state.upgrades[id] = want; changed = true }
    }
    if (changed) this.invalidate('stats')
    return changed
  }
  /** Pays available instant rewards once; collection stores the permanent rights.
   * A skipped instant reward has no deferred claim, including after a reload. */
  grantCurio(r: CurioReward): CurioGrantResult {
    const result: CurioGrantResult = {}
    if (r.floor) {
      const u = R.upgrades.get(r.floor.up)
      result.floor = { up: r.floor.up, lv: r.floor.lv, levels: 0 }
      // Collection does not open the upgrade. Its earned floor is already
      // stored by the named figure and applies when the upgrade is visible.
      if (u?.visible(this.state)) {
        const cur = this.state.upgrades[u.id] ?? 0
        let lv = Math.max(cur + (r.floor.now ?? 0), r.floor.lv)
        if (u.max !== undefined) lv = Math.min(u.max, lv)
        if (lv > cur) { this.state.upgrades[u.id] = lv; result.floor.levels = lv - cur }
        else if (r.floor.now) result.floor.skipped = 'maxed'
      } else if (r.floor.now) result.floor.skipped = 'locked'
    }
    // The collection (and any simultaneous rule or major figure) has already
    // changed the state. Read production and prestige from that current state.
    if (r.burst || r.cut) this.invalidate('stats')
    if (r.burst) {
      const { res, min } = r.burst
      // Current burst rewards use these three economies. Registry presence or
      // a prebuilt future drawing must not grant access to an unopened currency.
      const open = res === 'mana' || res === 'insight' && this.isUnlocked('node', 'altar')
        || res === 'aether' && this.state.ward >= 3 && this.hasResearch('r.pent')
      const amount = open ? this.rate(res).mul(60 * min) : new Decimal(0)
      result.burst = { res, amount: amount.toString(), ...(!amount.gt(0) ? { skipped: open ? 'zero' as const : 'locked' as const } : {}) }
      if (amount.gt(0)) this.gain(res, amount)
    }
    if (r.cut) {
      const { layer, frac } = r.cut
      const open = layer === 'reforge' ? this.canReforge() : layer === 'ascend' ? this.canAscend() : this.canUnify()
      const amount = open ? this.settlePrestige(layer, Math.max(0, Math.min(1, frac))) : new Decimal(0)
      result.cut = { layer, amount: amount.toString(), ...(!amount.gt(0) ? { skipped: open ? 'zero' as const : 'locked' as const } : {}) }
    }
    if (r.startMana) result.startMana = r.startMana
    this.invalidate('stats')
    return result
  }
  private gain(res: string, value: Decimal | number): void {
    const amount = new Decimal(value)
    if (!amount.gt(0)) return
    const s = this.state
    s.res[res] = (s.res[res] ?? new Decimal(0)).add(amount)
    if (res === 'mana') { s.run.manaTotal = s.run.manaTotal.add(amount); s.life.manaTotal = s.life.manaTotal.add(amount) }
    if (res === 'insight') s.run.insightTotal = s.run.insightTotal.add(amount)
  }

  tick(dt: number, onlineSeconds = dt): void {
    for(const _remaining of this.tickSteps(dt,onlineSeconds)) { /* Preserve the original synchronous API. */ }
  }

  /** Approximate only the remaining offline interval; defer all automation to live ticks. */
  settleAtCurrentRates(seconds: number): void {
    if (this.state.speedrun || !Number.isFinite(seconds) || seconds <= 0) return
    const rates = this.produce
    for (const [res, rate] of Object.entries(rates)) {
      if (rate.gt(0)) this.gain(res, rate.mul(seconds))
      else if (res.startsWith('ink.') && rate.lt(0)) this.state.res[res] = (this.state.res[res] ?? new Decimal(0)).add(rate.mul(seconds)).max(0)
    }
    this.state.run.time += seconds
    this.state.life.playTime += seconds
    this.state.automationPhase = (this.state.automationPhase + seconds) % .5
  }

  /** Yield only after a complete original automation step; resume never repeats interval setup. */
  *tickSteps(dt:number,onlineSeconds=dt,resumed=false):Generator<number,void> {
    if (!(dt > 0)) return
    if(!resumed&&this.state.automationPhase<=1e-9)this.applyCurioFloors()
    // Select the interval's source before accruing any time, including the first
    // frame after enabling a schedule or importing a save.
    if(!resumed)this.runWeightedSupply()
    if (this.state.speedrun && Number.isFinite(onlineSeconds) && onlineSeconds > 0) this.state.speedrun.elapsed += onlineSeconds
    let left = dt
    while (left > 1e-9) {
      const wake = this.automationWake()
      const step = Math.min(left, wake, inkProductionWake(this))
      // A single familiar pulse has no interior peak samples. Its endpoint is
      // observed below, after crediting production, before any automatic action.
      if (!(step === wake && step === .5 - this.state.automationPhase)) this.observeReforgePeak(step)
      const production = this.productionFor(step)
      for (const [res, rate] of Object.entries(production.rates)) {
        if (rate.gt(0)) this.gain(res, rate.mul(step))
        else if (res.startsWith('ink.') && rate.lt(0)) this.state.res[res] = this.state.res[res].add(rate.mul(step)).max(0)
      }
      finishInkOrders(this, production)
      this.state.run.time += step
      this.state.life.playTime += step
      settleDimensionProgress(this,step)
      this.state.automationPhase = (this.state.automationPhase + step) % 0.5
      left -= step
      if (Math.abs(step - wake) < 1e-7) {
        this.state.automationPhase = 0
        if (this.canReforge()) {
          const r = this.reforgeRate()
          if (r.gt(0) && r.gt(this.reforgePeak())) { this.state.run.peakLg = resetRateLog(r); delete this.state.run.peak }
        }
        this.runFamiliars()
      }
      this.checkUnlocks()
      // Apply passive rewards before the next production segment, without
      // granting sub-frame callers an earlier event-clock opportunity.
      if(this.state.automationPhase<=1e-9)this.applyCurioFloors()
      yield left
    }
    this.bus.emit('tick', dt)
  }

  /** Stored preference, independent of unlocks and temporary pauses. */
  familiarEnabled(id: string): boolean {
    return this.state.familiars[id] ?? !['fam.crown', 'fam.ascend', 'fam.unity'].includes(id)
  }

  setFamiliarEnabled(id: string, enabled: boolean): void {
    if (!R.familiars.has(id)) return
    if (this.state.familiars[id] === enabled) return
    const changed = this.familiarEnabled(id) !== enabled
    this.state.familiars[id] = enabled
    if (changed) this.recordAction('familiar', { id, enabled })
    this.invalidate('flow')
  }

  setAutomation(options: Partial<GameState['automation']>): void {
    if (Object.entries(options).every(([key, value]) => this.state.automation[key as keyof GameState['automation']] === value)) return
    this.state.automation = { ...this.state.automation, ...options }
    this.recordAction('automation', { ...this.state.automation })
    this.invalidate('flow')
  }

  familiarPauseReason(id: string): string | undefined {
    const f = R.familiars.get(id)
    if (!f || !this.hasGrant(f.grant) || !this.familiarEnabled(id)) return
    return f.pauseReason?.(this)
  }

  runFamiliars(): void {
    const wasAutomating = this.automating
    this.automating = true
    try { this.actionBatch(() => {
      this.runSupplyGoal()
      if (this.hasGrant('automation.queue') && this.familiarEnabled('fam.queue')) this.runGoalQueue()
      for (const f of R.familiars.all()) {
        if (!this.familiarEnabled(f.id) || !this.hasGrant(f.grant) || f.pauseReason?.(this)) continue
        if (f.act) f.act(this)
        if (!f.upgrade) continue
        this.buyUpgradeN(f.upgrade, Math.max(0, (this.state.flags[`rebuild.${f.upgrade}`] ?? 0) - (this.state.upgrades[f.upgrade] ?? 0)))
        let guard = 0
        while (guard++ < 20 && this.buyUpgrade(f.upgrade, true)) { /* buy while affordable */ }
      }
    }, 'automation') } finally { this.automating = wasAutomating }
  }

  /** Content-registered milestone checks, run every tick. */
  static unlockChecks: ((g: Game) => void)[] = []
  static grantChecks: ((g: Game, grant: string) => boolean)[] = []
  static readyGoalChecks: ((g: Game) => boolean)[] = []

  activeGoal(): ProgressGoal | undefined {
    return this.state.automation.queue.find(goal => !goalComplete(this, goal))
  }

  saveSupplyPlan(currency: string, name: string, blueprint = this.state.blueprint, ley = this.state.ley): boolean {
    const plan={name:name.trim().slice(0,80),blueprint:clone(blueprint),ley:clone(ley)}
    if (!R.resources.has(currency) || !plan.name || !this.supplyPlanValid(plan)) return false
    this.state.supplyPlans[currency]=plan
    this.invalidate('flow'); return true
  }

  /** Create a source-only preset. The live amplifier chain, allocation and ley
   * layout are reused even after the player edits them. No extra slot is used. */
  saveSourcePlan(currency: string, name: string, node: string, design: string): boolean {
    if (!this.hasGrant('automation.queue') || !R.resources.has(currency) || !name.trim() || this.productionShape(design)?.kind !== 'generator') return false
    const original = this.state.blueprint.nodes.find(n => n.id === node)
    if (!original || original.type !== 'sigil' || this.productionShape(original.design ?? '')?.kind !== 'generator') return false
    const blueprint = clone(this.state.blueprint)
    const visited = new Set<string>()
    let current = blueprint.nodes.find(n => n.id === node)
    while (current) {
      if (visited.has(current.id)) return false
      visited.add(current.id)
      const outgoing = blueprint.links.filter(l => l.from === current!.id)
      if (new Set(outgoing.map(l => `${l.to}:${l.toPort}`)).size > 1) return false
      current.cfg = current.id === node ? { ...current.cfg, combined: 1 } : { ...current.cfg, separate: 0 }
      blueprint.links = blueprint.links.filter(l => l.from !== current!.id)
      if (outgoing[0]) blueprint.links.push({ ...outgoing[0], fromPort: 'out' })
      const next = outgoing[0] && blueprint.nodes.find(n => n.id === outgoing[0].to)
      current = next?.type === 'sigil' && this.productionShape(next.design ?? '')?.kind === 'amplifier' ? next : undefined
    }
    const plan: SupplyPlan = { name: name.trim().slice(0, 80), blueprint, ley: clone(this.state.ley), source: { node, design } }
    if (!this.state.designs[design].doc.shapes.every(s => this.isUnlocked('prim', s.prim))) return false
    this.setBlueprint(blueprint)
    this.state.supplyPlans[currency] = plan
    this.invalidate('flow'); return true
  }

  supplyBlueprint(plan: SupplyPlan): Blueprint {
    if (!plan.source) return plan.blueprint
    return { ...this.state.blueprint, nodes: this.state.blueprint.nodes.map(n => n.id === plan.source!.node
      ? { ...n, design: plan.source!.design, cfg: { ...n.cfg, combined: 1 } } : n) }
  }

  applySupplyPlan(plan: SupplyPlan): void {
    const bp = this.supplyBlueprint(plan)
    if (blueprintMeaning(bp) !== blueprintMeaning(this.state.blueprint)) this.setBlueprint(bp)
    if (!plan.source && JSON.stringify(plan.ley) !== JSON.stringify(this.state.ley)) this.setLey(plan.ley)
  }

  removeSupplyPlan(currency: string): boolean {
    if (!this.state.supplyPlans[currency]) return false
    delete this.state.supplyPlans[currency]
    if (this.state.automation.supplyCurrency === currency) this.state.automation.supplyCurrency = ''
    this.invalidate('flow'); return true
  }

  supplyPlanValid(plan: SupplyPlan): boolean {
    const stats=this.stats,designs=this.designsKey(),cached=this.supplyValidity.get(plan)
    if(!plan.source && cached?.stats===stats && cached.designs===designs)return cached.valid
    const blueprint = this.supplyBlueprint(plan)
    const valid=(!plan.source || this.state.blueprint.nodes.some(n => n.id === plan.source!.node && n.type === 'sigil' && n.cfg?.combined === 1)
      && this.productionShape(plan.source.design)?.kind === 'generator')
      && this.slotsUsed(blueprint)<=this.slotsMax()
      && blueprint.nodes.filter(n=>n.type==='ink-source').length<=1
      && blueprint.nodes.every(n=>R.nodes.has(n.type) && this.isUnlocked('node',n.type) && (n.type!=='sigil'
        || !!this.state.designs[n.design??''] && this.state.designs[n.design!].doc.shapes.every(s=>this.isUnlocked('prim',s.prim))))
    this.supplyValidity.set(plan,{stats,designs,valid});return valid
  }

  supplyRates(plan: SupplyPlan): Record<string,Decimal> {
    const stats=this.stats,designs=this.designsKey(),direct=this.supplyPlanForecasts.get(plan)
    if(!plan.source && direct?.stats===stats && direct.designs===designs)return direct.rates
    const blueprint = this.supplyBlueprint(plan), ley = plan.source ? this.state.ley : plan.ley
    const key=JSON.stringify([blueprint,ley])
    const cached=this.supplyForecasts.get(key)
    if (cached?.stats===stats && cached.designs===designs) {this.supplyPlanForecasts.set(plan,cached);return cached.rates}
    const state=this.economicSnapshot();state.blueprint=blueprint;state.ley=ley
    const probe=new Game(state)
    probe.cache=new Map(this.cache);probe.cacheWeight=this.cacheWeight
    if (this.geometrySigils?.key === probe.geometryContextKey()) probe.geometryEngine().reuse(this.geometrySigils.engine)
    probe.productionShapes=new Map(this.productionShapes);probe.productionShapeBytes=this.productionShapeBytes
    probe.processingShapes=new Map(this.processingShapes)
    const rates=probe.produce
    const prediction={stats,designs,rates}
    this.supplyForecasts.set(key,prediction);this.supplyPlanForecasts.set(plan,prediction)
    if (this.supplyForecasts.size>R.resources.all().length*2) this.supplyForecasts.delete(this.supplyForecasts.keys().next().value!)
    return rates
  }

  goalFunding(cost: Cost): {eta:Decimal;missing:string[]} {
    const settlement = this.settlementFundingCost(cost)
    if (settlement) cost = settlement
    const weighted = weightedFunding(this, Object.fromEntries(Object.entries(cost).map(([id, value]) => [id, new Decimal(value)])))
    if (weighted) return weighted
    const current=this.affordability(cost), planned=scheduleSupply(this,cost)
    return planned && planned.eta.lt(current.eta) ? {eta:planned.eta,missing:planned.missing} : current
  }

  /** A queue produces mana first for a missing reset currency. The subsequent
   * material phase starts after settlement, preserving the shared source chain. */
  settlementFundingCost(cost: Cost): Cost | undefined {
    for (const [currency, layer] of [['seal', 'unity'], ['crown', 'ascend'], ['stardust', 'reforge']] as const) {
      const missing = new Decimal(cost[currency] ?? 0).sub(this.state.res[currency] ?? 0)
      if (!missing.gt(0)) continue
      const amount = R.prestige.must(layer).amountForGain?.(this.state, this.stats, missing, this.crystallizationFactor())
      if (amount) return { mana: this.state.res.mana.add(amount.sub(this.state.run.manaTotal).max(0)) }
    }
    return undefined
  }

  private runSupplyGoal(): void {
    if (this.runWeightedSupply()) return
    if (!this.state.automation.supply || !this.familiarEnabled('fam.queue')) return
    const goal=this.activeGoal();if (!goal) return
    const status=goalProgress(this,goal);if (!status.ready || status.complete) return
    const cost=this.supplyGoalCost(this.settlementFundingCost(status.cost) ?? status.cost),choice=scheduleSupply(this,cost), plan=choice?.currency ? this.state.supplyPlans[choice.currency] : undefined
    if (!plan || choice!.eta.gt(this.affordability(cost).eta)) return
    this.state.automation.supplyCurrency=choice!.currency
    this.applySupplyPlan(plan)
  }

  private runWeightedSupply(): boolean {
    const choice = weightedSupply(this)
    if (!choice) return false
    this.state.automation.supplyCurrency = choice.currency
    this.applySupplyPlan(this.state.supplyPlans[choice.currency])
    return true
  }

  enqueueGoal(goal: ProgressGoal): void {
    if (goal.kind === 'research' && (isRetiredInfinityResearch(goal.id) || R.research.get(goal.id)?.disabled)) return
    if (this.state.automation.queue.some(q => JSON.stringify(q) === JSON.stringify(goal))) return
    this.setAutomation({ queue: [...this.state.automation.queue, goal] })
  }

  runGoalQueue(): void {
    for (let i = 0; i < 128; i++) {
      const goal = this.activeGoal()
      if (!goal || !actGoal(this, goal)) break
    }
    this.state.automation.queue = this.state.automation.queue.filter(g => !goalComplete(this, g))
  }

  checkUnlocks(): void {
    this.actionBatch(() => { for (const fn of Game.unlockChecks) fn(this) }, 'system')
  }

  /** Simulate elapsed time in chunks (offline progress). Returns resource gains. */
  simulate(seconds: number): Record<string, Decimal> {
    if (this.state.speedrun) return {}
    const before: Record<string, Decimal> = {}
    for (const [k, v] of Object.entries(this.state.res)) before[k] = v
    this.tick(seconds, 0)
    const out: Record<string, Decimal> = {}
    for (const [k, v] of Object.entries(this.state.res)) {
      const d = v.sub(before[k] ?? 0)
      if (d.gt(0)) out[k] = d
    }
    return out
  }
}

/** Design quality P: total output for generators, (m − 1) × T for amplifiers. */
// The ring inscription is excluded: P measures the geometry alone (gates, trials and the album read P).
export function designP(a: SigilAnalysis): number {
  const total = a.ins?.raw.total ?? a.total
  const m = a.ins?.raw.m ?? a.m
  return a.kind === 'generator' ? total : Math.max(0, m - 1) * a.T
}

/** Default ley position: nodes spread on a ring until the player moves them. */
export function defaultLeyPos(i: number, n: number): { x: number; y: number } {
  const a = Math.PI / 2 - (2 * Math.PI * i) / Math.max(1, n)
  return { x: 0.72 * Math.cos(a), y: 0.72 * Math.sin(a) }
}

/** Release only the exact saved body, after the editor's geometry and economy jobs finish. */
export function completeDesignSolve(g: Game, id: string, doc: SigilDoc, analysis: SigilAnalysis, context: string, version: string, production?: ProductionShape): boolean {
  const d = g.state.designs[id]
  if (!d?.unresolved || !sameDoc(d.doc, doc)
    || g.state.flags['dimension.migrated']&&!g.designToolsAvailable(doc)
    || context !== g.geometryContextKey() || version !== g.designsKey()) return false
  delete d.unresolved
  g.invalidate('flow')
  g.rememberAnalysis(id, doc, analysis, g.ctx(), g.designsKey(), context)
  if (production) g.rememberSolvedProduction(id, production)
  g.resumeSolvedInstances()
  g.bus.emit('design:saved', { id, created: false })
  return true
}

/** Draft readiness excludes its own saved flag, permitting explicit self-recursion. */
export function designDependenciesReady(g: Game, doc: SigilDoc, selfId?: string): boolean {
  return g.referencedDesignKey(doc).split(',').every(ref => !ref.endsWith(':unsolved') || ref.startsWith(`${selfId}:`))
}
