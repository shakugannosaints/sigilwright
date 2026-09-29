import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { EventBus } from '../events/bus'
import { StatSheet, type Modifier, type StatDef } from '../stats/stats'
import { analyze } from '../sigil/analyze'
import type { AnalyzeContext, SigilAnalysis, SigilDoc } from '../sigil/types'
import { solveBlueprint, wouldCycle, type FlowSolution } from '../graph/solve'
import type { BPNode, Blueprint } from '../graph/types'
import { newState } from './state'
import type { GameState, NodeEnv, SnapSetDef } from './types'

export interface GameEvents extends Record<string, unknown> {
  change: void
  tick: number
  'rule:aware': { rule: string }
  'rule:mastered': { rule: string; via: 'free' | 'research' }
  'named:found': { id: string }
  'research:done': { id: string }
  'upgrade:bought': { id: string; level: number }
  'star:lit': { id: string }
  reforge: { gain: Decimal }
  'design:saved': { id: string; created: boolean }
  unlock: { what: string }
  'blueprint:change': void
}

export type Cost = Record<string, Decimal>

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))

export class Game {
  state: GameState
  readonly bus = new EventBus<GameEvents>()
  private _stats?: StatSheet
  private _ctx?: AnalyzeContext
  private _ctxKey = ''
  private _flow?: FlowSolution
  private cache = new Map<string, { key: string; a: SigilAnalysis }>()
  private famTimer = 0

  constructor(state?: GameState) {
    this.state = state ?? newState()
  }

  // ── Stats & context ─────────────────────────────────────────
  modifiers(): Modifier[] {
    const s = this.state
    const mods: Modifier[] = []
    for (const u of R.upgrades.all()) {
      const L = s.upgrades[u.id] ?? 0
      if (L > 0) mods.push(...u.mods(L))
    }
    for (const id of s.research) mods.push(...(R.research.get(id)?.mods ?? []))
    for (const id of s.stars) mods.push(...(R.stars.get(id)?.mods ?? []))
    for (const id of Object.keys(s.named)) mods.push(...(R.named.get(id)?.bonus ?? []))
    return mods
  }

  get stats(): StatSheet {
    if (!this._stats) {
      const defs = new Map<string, StatDef>(R.stats.all().map(d => [d.id, d]))
      this._stats = new StatSheet(defs, this.modifiers())
    }
    return this._stats
  }

  /** Analysis context derived from the current stats and rule states. */
  ctx(): AnalyzeContext {
    if (!this._ctx) {
      const st = this.stats
      const mods = st.modifiers()
      const rules = { ...this.state.rules }
      const tunes = new Map<string, number>()
      for (const m of mods) if (m.stat.startsWith('tune.') && m.op === 'mul') tunes.set(m.stat.slice(5), (tunes.get(m.stat.slice(5)) ?? 1) * m.value)
      this._ctx = {
        capacity: st.get('capacity'),
        precision: st.get('precision'),
        symCap: st.get('symCap'),
        junctionCap: st.get('junctionCap'),
        ruleState: id => rules[id] ?? 'unknown',
        tune: (k, f) => f * (tunes.get(k) ?? 1),
      }
      this._ctxKey = JSON.stringify([this._ctx.capacity, this._ctx.precision, this._ctx.symCap, this._ctx.junctionCap, rules, [...tunes]])
    }
    return this._ctx
  }

  invalidate(what: 'stats' | 'flow' = 'stats'): void {
    if (what === 'stats') { this._stats = undefined; this._ctx = undefined }
    this._flow = undefined
    this.bus.emit('change', undefined)
  }

  analyzeDoc(doc: SigilDoc): SigilAnalysis {
    return analyze(doc, this.ctx())
  }

  analysisFor(designId: string): SigilAnalysis | undefined {
    const d = this.state.designs[designId]
    if (!d) return undefined
    const ctx = this.ctx()
    const key = `${d.rev}|${this._ctxKey}`
    const hit = this.cache.get(designId)
    if (hit && hit.key === key) return hit.a
    const a = analyze(d.doc, ctx)
    this.cache.set(designId, { key, a })
    return a
  }

  // ── Unlocks ─────────────────────────────────────────────────
  hasResearch(id: string): boolean {
    return this.state.research.includes(id)
  }

  isUnlocked(kind: 'prim' | 'construct' | 'node' | 'tool', id: string): boolean {
    if (kind === 'prim') { const u = R.primitives.get(id)?.unlock; return u === null || (!!u && this.hasResearch(u)) }
    if (kind === 'construct') { const u = R.constructs.get(id)?.unlock; return u === null || (!!u && this.hasResearch(u)) }
    if (kind === 'node') {
      const u = R.nodes.get(id)?.unlock
      if (u === null) return true
      if (!u) return false
      return u.startsWith('r.') ? this.hasResearch(u) : !!this.state.flags[u]
    }
    return R.research.all().some(r => r.unlocks.tools?.includes(id) && this.hasResearch(r.id))
  }

  hasGrant(grant: string): boolean {
    return this.state.stars.some(s => R.stars.get(s)?.grants?.includes(grant))
  }

  // ── Drafting aids ───────────────────────────────────────────
  /** Angle-snap division sets currently available in the studio. */
  snapSets(): SnapSetDef[] {
    return R.snapSets.all().filter(x => !x.unlock || (this.state.upgrades[x.unlock.upgrade] ?? 0) >= x.unlock.level)
  }

  // ── Codex news ──────────────────────────────────────────────
  /** Keys of codex entries currently on offer, grouped by codex tab. */
  codexEntries(): { research: string[]; rules: string[]; named: string[] } {
    return {
      research: R.research.all().filter(r => this.researchReady(r.id)).map(r => `r:${r.id}`),
      rules: Object.entries(this.state.rules).filter(([, st]) => st === 'aware').map(([id]) => `rule:${id}`),
      named: Object.keys(this.state.named).map(id => `named:${id}`),
    }
  }

  /** Entries the player has yet to look at; `tab` narrows the result to one codex tab. */
  codexNews(tab?: 'research' | 'rules' | 'named'): string[] {
    const e = this.codexEntries()
    const seen = new Set(this.state.seen)
    const keys = tab ? e[tab] : [...e.research, ...e.rules, ...e.named]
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
  nodeEnv(node: BPNode): NodeEnv {
    const env: NodeEnv = { stats: this.stats, k: this.stats.get('k') }
    if (node.type === 'sigil' && node.design) {
      let a = this.analysisFor(node.design)
      if (a && a.kind === 'amplifier' && !this.hasResearch('r.amplifier')) a = { ...a, m: 1, T: 0 }
      env.analysis = a
    }
    return env
  }

  activeSigilNodes(): Set<string> {
    const max = Math.floor(this.stats.get('slots'))
    const ids = this.state.blueprint.nodes.filter(n => R.nodes.get(n.type)?.usesSlot).map(n => n.id)
    return new Set(ids.slice(0, max))
  }

  get flow(): FlowSolution {
    if (!this._flow) {
      const active = this.activeSigilNodes()
      this._flow = solveBlueprint(this.state.blueprint, {
        type: id => R.nodes.get(id),
        env: n => this.nodeEnv(n),
        active: n => !R.nodes.get(n.type)?.usesSlot || active.has(n.id),
      })
    }
    return this._flow
  }

  rate(res: string): number {
    return this.flow.produce[res] ?? 0
  }

  // ── Costs & purchases ───────────────────────────────────────
  upgradeCost(id: string, level = this.state.upgrades[id] ?? 0): Decimal {
    const u = R.upgrades.must(id)
    return new Decimal(u.baseCost).mul(Decimal.pow(u.growth, level)).floor()
  }

  canAfford(cost: Record<string, Decimal | number>): boolean {
    return Object.entries(cost).every(([k, v]) => (this.state.res[k] ?? new Decimal(0)).gte(v))
  }

  private pay(cost: Record<string, Decimal | number>): void {
    for (const [k, v] of Object.entries(cost)) this.state.res[k] = this.state.res[k].sub(v)
  }

  upgradeMaxed(id: string): boolean {
    const u = R.upgrades.must(id)
    return u.max !== undefined && (this.state.upgrades[id] ?? 0) >= u.max
  }

  buyUpgrade(id: string, silent = false): boolean {
    const u = R.upgrades.get(id)
    if (!u || !u.visible(this.state) || this.upgradeMaxed(id)) return false
    const cost = { [u.currency]: this.upgradeCost(id) }
    if (!this.canAfford(cost)) return false
    this.pay(cost)
    const level = (this.state.upgrades[id] ?? 0) + 1
    this.state.upgrades[id] = level
    this.invalidate('stats')
    if (!silent) this.bus.emit('upgrade:bought', { id, level })
    return true
  }

  researchVisible(id: string): boolean {
    const r = R.research.get(id)
    if (!r) return false
    if (r.gateRule) return this.state.rules[r.gateRule] !== 'unknown'
    return true
  }

  researchReady(id: string): boolean {
    const r = R.research.get(id)
    return !!r && this.researchVisible(id) && !this.hasResearch(id) && r.requires.every(q => this.hasResearch(q))
  }

  research(id: string): boolean {
    const r = R.research.get(id)
    if (!r || !this.researchReady(id) || !this.canAfford(r.cost)) return false
    this.pay(r.cost)
    this.state.research.push(id)
    for (const rule of R.rules.all()) {
      if (rule.research === id || r.unlocks.rules?.includes(rule.id)) {
        if (this.state.rules[rule.id] !== 'mastered') {
          this.state.rules[rule.id] = 'mastered'
          this.bus.emit('rule:mastered', { rule: rule.id, via: 'research' })
        }
      }
    }
    this.invalidate('stats')
    this.bus.emit('research:done', { id })
    return true
  }

  starReady(id: string): boolean {
    const s = R.stars.get(id)
    return !!s && !this.state.stars.includes(id) && s.requires.every(q => this.state.stars.includes(q))
  }

  lightStar(id: string): boolean {
    const s = R.stars.get(id)
    if (!s || !this.starReady(id)) return false
    const cost = { stardust: new Decimal(s.cost) }
    if (!this.canAfford(cost)) return false
    this.pay(cost)
    this.state.stars.push(id)
    for (const f of R.familiars.all()) if (s.grants?.includes(f.grant)) this.state.familiars[f.id] = true
    this.invalidate('stats')
    this.bus.emit('star:lit', { id })
    return true
  }

  reforgeGain(): Decimal {
    return R.prestige.must('reforge').gain(this.state, this.stats)
  }

  canReforge(): boolean {
    return R.prestige.must('reforge').canReset(this.state, this.stats) && this.reforgeGain().gte(1)
  }

  reforge(): Decimal {
    if (!this.canReforge()) return new Decimal(0)
    const layer = R.prestige.must('reforge')
    const gain = this.reforgeGain()
    const runTime = this.state.run.time
    this.state.res.stardust = this.state.res.stardust.add(gain)
    this.state.life.stardustTotal = this.state.life.stardustTotal.add(gain)
    this.state.life.reforges++
    if (!this.state.life.fastestReforge || runTime < this.state.life.fastestReforge) this.state.life.fastestReforge = runTime
    const kept = R.upgrades.all().filter(u => u.keep && this.state.upgrades[u.id]).map(u => [u.id, this.state.upgrades[u.id]] as const)
    layer.apply(this.state, this.stats)
    for (const [id, L] of kept) this.state.upgrades[id] = Math.max(L, this.state.upgrades[id] ?? 0)
    this.invalidate('stats')
    this.state.res.mana = new Decimal(this.stats.get('start.mana'))
    this.bus.emit('reforge', { gain })
    return gain
  }

  // ── Designs ─────────────────────────────────────────────────
  private uid(prefix: string): string {
    return `${prefix}${this.state.nextId++}`
  }

  createDesign(name: string, doc: SigilDoc): string {
    const id = this.uid('d')
    const now = Date.now()
    this.state.designs[id] = { id, name, doc: clone(doc), rev: 1, history: [], created: now, updated: now }
    this.state.designOrder.push(id)
    this.state.life.designsSaved++
    this.invalidate('flow')
    this.bus.emit('design:saved', { id, created: true })
    return id
  }

  saveDesign(id: string, doc: SigilDoc, name?: string): void {
    const d = this.state.designs[id]
    if (!d) return
    d.history.unshift({ rev: d.rev, doc: d.doc, at: d.updated })
    d.history = d.history.slice(0, 10)
    d.doc = clone(doc)
    d.rev++
    d.updated = Date.now()
    if (name) d.name = name
    this.state.life.designsSaved++
    this.invalidate('flow')
    this.pruneLinks()
    this.blueprintChanged()
    this.bus.emit('design:saved', { id, created: false })
  }

  renameDesign(id: string, name: string): void {
    const d = this.state.designs[id]
    if (d && name.trim()) { d.name = name.trim(); this.invalidate('flow') }
  }

  deleteDesign(id: string): void {
    if (!this.state.designs[id]) return
    delete this.state.designs[id]
    this.state.designOrder = this.state.designOrder.filter(x => x !== id)
    this.removeNodes(this.state.blueprint.nodes.filter(n => n.design === id).map(n => n.id))
    this.invalidate('flow')
  }

  instancesOf(id: string): number {
    return this.state.blueprint.nodes.filter(n => n.design === id).length
  }

  // ── Blueprint ───────────────────────────────────────────────
  slotsUsed(): number {
    return this.state.blueprint.nodes.filter(n => R.nodes.get(n.type)?.usesSlot).length
  }

  slotsMax(): number {
    return Math.floor(this.stats.get('slots'))
  }

  canAddNode(type: string): boolean {
    const t = R.nodes.get(type)
    if (!t || !this.isUnlocked('node', type)) return false
    return !t.usesSlot || this.slotsUsed() < this.slotsMax()
  }

  addNode(type: string, x: number, y: number, design?: string, cfg?: Record<string, number>): string | null {
    if (!this.canAddNode(type)) return null
    const id = this.uid('n')
    this.state.blueprint.nodes.push({ id, type, x, y, ...(design ? { design } : {}), ...(cfg ? { cfg } : {}) })
    this.blueprintChanged()
    return id
  }

  removeNodes(ids: string[]): void {
    const set = new Set(ids)
    const bp = this.state.blueprint
    bp.nodes = bp.nodes.filter(n => !set.has(n.id))
    bp.links = bp.links.filter(l => !set.has(l.from) && !set.has(l.to))
    this.blueprintChanged()
  }

  moveNode(id: string, x: number, y: number): void {
    const n = this.state.blueprint.nodes.find(n => n.id === id)
    if (n) { n.x = x; n.y = y }
  }

  setNodeCfg(id: string, cfg: Record<string, number>): void {
    const n = this.state.blueprint.nodes.find(n => n.id === id)
    if (!n) return
    n.cfg = { ...(n.cfg ?? {}), ...cfg }
    // Drop links from ports that no longer exist.
    const ports = R.nodes.get(n.type)?.ports(n, this.nodeEnv(n)) ?? []
    this.state.blueprint.links = this.state.blueprint.links.filter(l => l.from !== id || ports.some(p => p.id === l.fromPort))
    this.blueprintChanged()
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
    // One link per output port: a new link replaces the old one.
    bp.links = bp.links.filter(l => !(l.from === from && l.fromPort === fromPort))
    const id = this.uid('l')
    bp.links.push({ id, from, fromPort, to, toPort })
    this.blueprintChanged()
    return id
  }

  disconnect(linkIds: string[]): void {
    const set = new Set(linkIds)
    this.state.blueprint.links = this.state.blueprint.links.filter(l => !set.has(l.id))
    this.blueprintChanged()
  }

  setBlueprint(bp: Blueprint): void {
    this.state.blueprint = clone(bp)
    this.blueprintChanged()
  }

  /** Drop links whose ports disappeared (e.g. a design changed kind). */
  pruneLinks(): void {
    const bp = this.state.blueprint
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
    this._flow = undefined
    this.bus.emit('blueprint:change', undefined)
    this.bus.emit('change', undefined)
  }

  // ── Discovery ───────────────────────────────────────────────
  /** Called with live studio analyses: unknown resonances become aware; free rules become mastered. */
  notice(a: SigilAnalysis): void {
    let changed = false
    for (const id of a.unknown) {
      const rule = R.rules.get(id)
      if (!rule || this.state.rules[id] !== 'unknown') continue
      if (rule.discovery === 'free') {
        this.state.rules[id] = 'mastered'
        this.bus.emit('rule:mastered', { rule: id, via: 'free' })
      } else {
        this.state.rules[id] = 'aware'
        this.bus.emit('rule:aware', { rule: id })
      }
      changed = true
    }
    for (const n of a.named) {
      if (this.state.named[n.id]) continue
      this.state.named[n.id] = Date.now()
      this.bus.emit('named:found', { id: n.id })
      changed = true
    }
    if (changed) this.invalidate('stats')
  }

  // ── Time ────────────────────────────────────────────────────
  private gain(res: string, amount: number): void {
    if (!(amount > 0)) return
    const s = this.state
    s.res[res] = (s.res[res] ?? new Decimal(0)).add(amount)
    if (res === 'mana') { s.run.manaTotal = s.run.manaTotal.add(amount); s.life.manaTotal = s.life.manaTotal.add(amount) }
    if (res === 'insight') s.run.insightTotal = s.run.insightTotal.add(amount)
  }

  tick(dt: number): void {
    if (!(dt > 0)) return
    const produce = this.flow.produce
    for (const [res, rate] of Object.entries(produce)) this.gain(res, rate * dt)
    this.state.run.time += dt
    this.state.life.playTime += dt
    this.famTimer += dt
    if (this.famTimer >= 0.5) {
      this.famTimer = 0
      this.runFamiliars()
    }
    this.checkUnlocks()
    this.bus.emit('tick', dt)
  }

  runFamiliars(): void {
    for (const f of R.familiars.all()) {
      if (!this.hasGrant(f.grant) || this.state.familiars[f.id] === false) continue
      let guard = 0
      while (guard++ < 20 && this.buyUpgrade(f.upgrade, true)) { /* buy while affordable */ }
    }
  }

  /** Content-registered milestone checks, run every tick. */
  static unlockChecks: ((g: Game) => void)[] = []

  checkUnlocks(): void {
    for (const fn of Game.unlockChecks) fn(this)
  }

  /** Simulate elapsed time in chunks (offline progress). Returns resource gains. */
  simulate(seconds: number): Record<string, Decimal> {
    const before: Record<string, Decimal> = {}
    for (const [k, v] of Object.entries(this.state.res)) before[k] = v
    const steps = Math.min(4000, Math.max(1, Math.ceil(seconds / 5)))
    const dt = seconds / steps
    for (let i = 0; i < steps; i++) this.tick(dt)
    const out: Record<string, Decimal> = {}
    for (const [k, v] of Object.entries(this.state.res)) {
      const d = v.sub(before[k] ?? 0)
      if (d.gt(0)) out[k] = d
    }
    return out
  }
}
