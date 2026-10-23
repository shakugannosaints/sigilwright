/** Goal-directed serial-chain search. Candidate evaluation does not mutate player state. */
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { ELEMENTS, type SigilAnalysis, type SigilDoc } from '../../src/core/sigil/types'
import type { Blueprint, BPNode } from '../../src/core/graph/types'
import { type LeyState } from '../../src/core/ley/ley'
import { BAL } from '../../src/content/economy/balance'
import { circleAmp } from './growth-designs'
import { desarguesLayout, type LeyLayout } from './ley_layouts'
import type { StrategyConfig } from './strategy'
import type { ProductionShape } from '../../src/core/sigil/economy'
import { generatorRates } from '../../src/content/economy/nodes'
import { leyStrategyCandidates } from './ley-strategy'
import { compareResearchFunding, fundableResearch, preferredResearchGoal } from './research-goals'

type Rates = Record<string, Decimal>
type SourceShape = Omit<ProductionShape, 'quality'>
type Source = { id: string; analysis: SourceShape; flow: Rates }
type Amp = { id: string; analysis: SigilAnalysis }
/** Arrays follow growthBlueprint's slot-using node order; their sources use base (ley = 1) flow. */
type GrowthLey = number | readonly number[]
export interface GrowthPlan {
  main: number; aether: number; mainAmps: number; aetherAmps: number
  insight: number; bank: number; mainDesign: string; aetherDesign?: string; ampDesign?: string
  materialDesign?: string
  /** This plan's actual geometry is retained independently for every funding phase. */
  ley?: LeyLayout
  eta: Decimal; rates: Rates
}
const total = (f: Rates) => Object.values(f).reduce((s, x) => s.add(x), new Decimal(0))
const need = (g: Game, cost: Rates, id: string) => (cost[id] ?? new Decimal(0)).sub(g.state.res[id] ?? 0).max(0)

export function nextGrowthResearch(g: Game, decisionSeconds = 30) {
  const goal = g.activeGoal()
  const candidates = fundableResearch(g)
  const active = goal?.kind === 'research' ? candidates.find(r => r.id === goal.id) : undefined
  if (active) return preferredResearchGoal(g, candidates, active, decisionSeconds)
  const ready = candidates.filter(r => ['system', 'form'].includes(r.branch))
  // A missing elemental line must be constructed before its zero current income
  // can be used to rank the drawing method forever behind economic research.
  const opening = ready.find(r => r.branch === 'form' && Object.entries(g.researchCost(r.id)).some(([id, amount]) =>
    ['fire', 'earth', 'water', 'wind'].includes(id) && amount.gt(g.state.res[id]) && g.rate(id).eq(0) &&
    Object.values(g.state.designs).some(d => d.name === `audit resource source ${id}` &&
      (g.productionShape(d.id)?.output[id as 'fire' | 'earth' | 'water' | 'wind'] ?? 0) > 0)))
  if (opening) return opening
  const pending = ready.filter(r => !g.canAfford(g.researchCost(r.id)))
  return (pending.length ? pending : ready).sort((a, b) => compareResearchFunding(g, a, b))[0]
}

/** Physical channels let ordinary and aether share one real amplifier budget. */
const sourceTables = new WeakMap<Game, { stats: Game['stats']; version: string; ley: number; sources: Map<string, Source> }>()
const sourceShapes = new WeakMap<Game, { context: string; rows: Map<string, { key: string; shape: SourceShape; bytes: number }>; bytes: number }>()
function sourceShape(g: Game, id: string, cached: boolean): SourceShape {
  if (!cached) return g.productionShape(id)!
  const context = g.economicContextKey(), key = g.savedAnalysisKey(id)!
  let memo = sourceShapes.get(g)
  if (!memo || memo.context !== context) {
    memo = { context, rows: new Map(), bytes: 0 }; sourceShapes.set(g, memo)
  }
  const row = memo.rows.get(id)
  if (row?.key === key) { memo.rows.delete(id); memo.rows.set(id, row); return row.shape }
  if (row) { memo.rows.delete(id); memo.bytes -= row.bytes }
  const shape = g.productionShape(id)!, bytes = key.length * 2 + 512
  memo.rows.set(id, { key, shape, bytes }); memo.bytes += bytes
  // This bound controls memory only; evicted candidates are evaluated again.
  while (memo.rows.size > 1 && (memo.rows.size > 4096 || memo.bytes > 32 * 1024 * 1024)) {
    const oldest = memo.rows.keys().next().value!
    memo.bytes -= memo.rows.get(oldest)!.bytes; memo.rows.delete(oldest)
  }
  return shape
}
export function growthSource(g: Game, id: string, ley: number, cached = true): Source {
  const stats = g.stats, version = g.designsKey()
  let table = sourceTables.get(g)
  if (!table || table.stats !== stats || table.version !== version || table.ley !== ley) {
    table = { stats, version, ley, sources: new Map() }
    if (cached) sourceTables.set(g, table)
  }
  const hit = cached ? table.sources.get(id) : undefined
  if (hit) return hit
  const a = sourceShape(g, id, cached), raw = generatorRates({ stats, analysis: a, k: stats.get('k'), ley, unit: new Decimal(1), aetherUnit: new Decimal(1), inv: 1 })
  const f = Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(raw[e])]))
  const result = { id, analysis: a, flow: f }
  if (cached) table.sources.set(id, result)
  return result
}
const source = growthSource

function delivery(g: Game, f: Rates, bank: number, insight: number, fusion: boolean): Rates {
  const ether = f.aether, ordinary: Rates = { ...f, aether: new Decimal(0) }, sum = total(ordinary)
  const mana = ELEMENTS.reduce((s, e) => s.add(ordinary[e].mul(R.resources.must(e).condense ?? 1)), new Decimal(0))
  const kinds = ELEMENTS.filter(e => ordinary[e].mul(insight).gt('1e-9')).length
  const result: Rates = { mana: mana.mul(1 - bank - insight).mul(g.stats.getD('condense.mul')),
    insight: sum.mul(insight).mul(BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1))).mul(g.stats.getD('insight.mul')), aether: ether }
  if (!fusion) {
    for (const e of ELEMENTS) if (e !== 'aether') result[e] = ordinary[e].mul(bank)
  } else {
    // Four equal legal branches, each consumes its own pair; remaining channels are stored.
    const pairs = [['fire', 'water', 'steam'], ['fire', 'earth', 'magma'], ['wind', 'water', 'thunder'], ['earth', 'wind', 'dust']]
    for (const [a, b, product] of pairs) {
      const quarter = Object.fromEntries(ELEMENTS.map(e => [e, ordinary[e].mul(bank / 4)])), used = quarter[a].min(quarter[b])
      quarter[a] = quarter[a].sub(used); quarter[b] = quarter[b].sub(used)
      quarter[product] = quarter[product].add(used.mul(2 * BAL.ch2.fusionRatio).mul(g.stats.getD('fusion.mul')).mul(g.stats.getD(`${product}.mul`)))
      for (const e of ELEMENTS) if (e !== 'aether') result[e] = (result[e] ?? new Decimal(0)).add(quarter[e])
    }
  }
  return result
}

type GrowthCell = { main:number; aether:number; mainAmps:number; aetherAmps:number; ampDesign?:string;
  fullM:Decimal; fullI:Decimal; rates:Rates }
const physicalTables = new WeakMap<Game,{stats:Game['stats']; tables:Map<string,GrowthCell[]>}>()

function physicalCells(g:Game,main:Source,ether:Source|undefined,amps:Amp[],ley:GrowthLey,minimumMain:number,bank:number,
  material:Source|undefined,minimumGenerators:number,cached:boolean):GrowthCell[] {
  if (typeof ley !== 'number' && ley.length !== g.slotsMax()) throw new Error('Growth ley requires one multiplier per occupied slot')
  const slots = g.slotsMax() - (material ? 1 : 0), altar = g.isUnlocked('node', 'altar'), splitter = g.hasResearch('r.splitter'), fusion = g.hasResearch('r.fusion')
  const depth = Math.max(1, Math.floor(g.stats.get('amp.chain')))
  const efficiency = R.stats.has('amp.efficiency') ? g.stats.get('amp.efficiency') : 1
  const fullDepth = R.stats.has('amp.fullDepth') ? g.stats.get('amp.fullDepth') : depth
  const stats=g.stats,key=JSON.stringify([slots,depth,efficiency,fullDepth,altar,splitter,fusion,ley,minimumMain,bank,minimumGenerators,
    [main.id,main.flow],ether&&[ether.id,ether.flow],material&&[material.id,material.flow],
    amps.map(a=>[a.id,a.analysis.m,a.analysis.T]),ELEMENTS.map(e=>R.resources.must(e).condense),
    BAL.altar.ratio,BAL.altar.perKind,BAL.ch2.fusionRatio])
  let memo=physicalTables.get(g)
  if(!memo||memo.stats!==stats){memo={stats,tables:new Map()};if(cached)physicalTables.set(g,memo)}
  const hit=cached?memo.tables.get(key):undefined
  if(hit){memo.tables.delete(key);memo.tables.set(key,hit);return hit}
  const cells:GrowthCell[]=[]
  const pool: (Amp | undefined)[] = [undefined, ...amps]
  const nodeLey = (index: number) => typeof ley === 'number' ? ley : ley[index] ?? 1
  // Scalar callers already included ley in each source. Per-instance callers
  // supply base flows because the source positions depend on the candidate.
  const sourceWeight = (start: number, count: number) => typeof ley === 'number' ? count
    : Array.from({ length: count }, (_, i) => nodeLey(start + i)).reduce((sum, value) => sum + value, 0)
  for (const amp of pool) {
    const capacity = g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(amp?.analysis.T ?? 0)
    const multiplier = (index: number) => (amp?.analysis.m ?? 1) * (g.stats.get('ley.lens') >= 1 ? nodeLey(index) : 1)
    for (let m = minimumMain; m <= slots; m++) for (let e = 0; e <= (ether ? slots - m : 0); e++) {
      if (m + e + (material ? 1 : 0) < minimumGenerators) continue
      if (!m && !e) continue
      const spare = slots - m - e
      if (spare > depth * (Number(m > 0) + Number(e > 0))) continue
      if (!amp && spare !== 0) continue
      // Both amplifier chains precede the main, aether and optional material
      // generators in growthBlueprint. All of them occupy physical ley sites.
      const mw = sourceWeight(spare, m), ew = sourceWeight(spare + m, e), materialWeight = sourceWeight(spare + m + e, 1)
      const f = Object.fromEntries(ELEMENTS.map(id => [id, main.flow[id].mul(mw).add(ether?.flow[id].mul(ew) ?? 0).add(material?.flow[id].mul(materialWeight) ?? 0)]))
      const af = f.aether; f.aether = new Decimal(0)
      const follow = g.stats.get('amp.follow')
      for (let ma = 0; ma <= spare; ma++) {
        if (ma > depth || spare - ma > depth) continue
        if (!amp && ma || !e && ma !== spare || !m && ma) continue
        let mainFlow = f, etherFlow = af
        // Amp 0 is closest to the destination. Traverse each chain from its
        // largest index down, applying that instance's own gain at its depth.
        for (let j = 1; j <= ma; j++) {
          const full = total(mainFlow), gain = multiplier(ma - j) - 1
          const retained = Math.pow(efficiency, Math.max(0, j - fullDepth))
          const next = full.gt(0) ? capacity.div(full).min(1).mul(gain).add(1).pow(retained) : new Decimal(1)
          mainFlow = Object.fromEntries(ELEMENTS.map(id => [id, follow > 0 && mainFlow[id].gt(0)
            ? mainFlow[id].mul(mainFlow[id].add(mainFlow[id].min(capacity.add(mainFlow[id].mul(follow))).mul(gain)).div(mainFlow[id]).pow(retained)) : mainFlow[id].mul(next)]))
        }
        for (let j = 1; j <= spare - ma; j++) {
          const gain = multiplier(spare - j) - 1, retained = Math.pow(efficiency, Math.max(0, j - fullDepth))
          etherFlow = etherFlow.gt(0) ? etherFlow.mul(etherFlow.add(etherFlow.min(capacity.add(etherFlow.mul(follow))).mul(gain)).div(etherFlow).pow(retained)) : etherFlow
        }
        const initial = delivery(g, mainFlow, bank, altar ? .5 * (1 - bank) : 0, fusion)
        const fullM = initial.mana.div(altar ? (1 - bank) / 2 : 1 - bank)
        const fullI = altar ? initial.insight.div((1 - bank) / 2) : new Decimal(0)
        const rates = { ...initial, aether: etherFlow }
        cells.push({main:m,aether:e,mainAmps:ma,aetherAmps:spare-ma,ampDesign:amp?.id,fullM,fullI,rates})
      }
    }
  }
  if(cached){memo.tables.set(key,cells);while(memo.tables.size>32)memo.tables.delete(memo.tables.keys().next().value!)}
  return cells
}

export function searchGrowthPlan(g: Game, main: Source, ether: Source | undefined, amps: Amp[], cost: Rates,
  ley: GrowthLey = 1, minimumMain = 1, bank = .1, material?: Source, minimumGenerators = 1, useStock = true, manaReserve = .1,cached=true): GrowthPlan {
  const altar=g.isUnlocked('node','altar'),splitter=g.hasResearch('r.splitter')
  const gap=(id:string)=>(cost[id]??new Decimal(0)).sub(useStock?g.state.res[id]??0:0).max(0)
  const manaGap=gap('mana'),insightGap=gap('insight'),etherGap=gap('aether')
  const gaps=Object.entries(cost).map(([id])=>({id,amount:gap(id)}))
  let best:GrowthPlan|undefined
  for(const cell of physicalCells(g,main,ether,amps,ley,minimumMain,bank,material,minimumGenerators,cached)){
        if(etherGap.gt(0)&&!cell.aether&&main.flow.aether.eq(0))continue
        const mt=manaGap.eq(0)?new Decimal(0):manaGap.div(cell.fullM.max('1e-300'))
        const it=insightGap.eq(0)?new Decimal(0):insightGap.div(cell.fullI.max('1e-300'))
        const share=altar?splitter?Math.min(1-bank-manaReserve,Math.max(0,mt.add(it).gt(0)?it.div(mt.add(it)).mul(1-bank).toNumber():.08))
          :insightGap.gt(0)&&manaGap.eq(0)?1:0:0
        const rates:Rates={...cell.rates,mana:cell.fullM.mul(1-bank-share),insight:cell.fullI.mul(share)}
        const eta = gaps.reduce((s, {id,amount}) => amount.eq(0) ? s : s.max((rates[id] ?? new Decimal(0)).gt(0) ? amount.div(rates[id]) : Infinity), new Decimal(0))
        // Compare Decimal waits exactly, including below one second; no low-yield ceiling.
        if (best && !eta.lt(best.eta)) {
          if (!eta.eq(best.eta)) continue
          const score=rates.mana.mul(rates.insight.max(1)).mul(rates.aether.max(1))
          const bestScore=best.rates.mana.mul(best.rates.insight.max(1)).mul(best.rates.aether.max(1))
          if(!score.gt(bestScore))continue
        }
        best = {
          main: cell.main, aether: cell.aether, mainAmps: cell.mainAmps, aetherAmps: cell.aetherAmps, insight: share, bank,
          mainDesign: main.id, aetherDesign: ether?.id, ampDesign: cell.ampDesign, materialDesign: material?.id, eta, rates,
        }
  }
  if (!best) throw new Error('No legal growth plan')
  return best
}

export function growthBlueprint(g: Game, p: GrowthPlan): Blueprint {
  const nodes: BPNode[] = [{ id: 'growth-cond', type: 'condenser', x: 750, y: 0 }], links: Blueprint['links'] = []
  const add = (id: string, type: string, cfg?: Record<string, number>, design?: string) => nodes.push({ id, type, cfg, design, x: 0, y: 0 })
  const connect = (from: string, fromPort: string, to: string) => links.push({ id: `growth-wire-${links.length}`, from, fromPort, to, toPort: 'in' })
  let mainInput = 'growth-cond', aetherInput = 'growth-cond'
  if (!g.hasResearch('r.splitter') && p.insight > 0) { add('growth-altar', 'altar'); mainInput = 'growth-altar' }
  if (g.hasResearch('r.splitter')) {
    add('growth-split', 'splitter', { n: 3, w1: 1 - p.bank - p.insight, w2: p.insight, w3: p.bank })
    mainInput = 'growth-split'; connect(mainInput, 'o1', 'growth-cond')
    if (g.isUnlocked('node', 'altar')) { add('growth-altar', 'altar'); connect(mainInput, 'o2', 'growth-altar') }
    if (g.hasResearch('r.fusion') && p.bank) {
      add('growth-bank', 'splitter', { n: 2 }); connect(mainInput, 'o3', 'growth-bank')
      for (let pair = 0; pair < 2; pair++) {
        add(`growth-bank-${pair}`, 'splitter', { n: 2 }); connect('growth-bank', `o${pair + 1}`, `growth-bank-${pair}`)
        for (let k = 0; k < 2; k++) { const recipe = pair * 2 + k
          add(`growth-fusion-${recipe}`, 'fusion', { recipe }); connect(`growth-bank-${pair}`, `o${k + 1}`, `growth-fusion-${recipe}`) }
      }
    }
  }
  for (const [prefix, count] of [['main', p.mainAmps], ['aether', p.aetherAmps]] as const) {
    let previous = prefix === 'main' ? mainInput : aetherInput
    for (let i = 0; i < count; i++) { const id = `growth-${prefix}-amp-${i}`; add(id, 'sigil', undefined, p.ampDesign); connect(id, 'out', previous); previous = id }
    if (prefix === 'main') mainInput = previous; else aetherInput = previous
  }
  for (const [prefix, count, id] of [['main', p.main, p.mainDesign], ['aether', p.aether, p.aetherDesign]] as const)
    for (let i = 0; i < count; i++) { const node = `growth-${prefix}-gen-${i}`; add(node, 'sigil', undefined, id)
      const shape = g.productionShape(id!)!
      for (const channel of ELEMENTS) if (new Decimal(shape.economy?.output[channel] ?? shape.output[channel]).gt(0)) connect(node, channel, channel === 'aether' ? aetherInput : mainInput)
    }
  if (p.materialDesign) {
    add('growth-material', 'sigil', undefined, p.materialDesign)
    const shape = g.productionShape(p.materialDesign)!
    for (const channel of ELEMENTS) if (new Decimal(shape.economy?.output[channel] ?? shape.output[channel]).gt(0))
      connect('growth-material', channel, channel === 'aether' ? aetherInput : mainInput)
  }
  return { nodes, links }
}

function chooseLey(g: Game): { layout?: LeyLayout; multiplier: GrowthLey }[] {
  if (!g.leyOpen()) return [{ multiplier: 1 }]
  const current = g.leyPoints(), count = g.slotsMax()
  // Every candidate fills the same actual slot budget. Roles affect the reported
  // mean; each instance's multiplier is independent of its generator/amp role.
  const points = Array.from({ length: count }, (_, i) => ({
    x: current[i]?.x ?? .72 * Math.cos(i * 2 * Math.PI / count),
    y: current[i]?.y ?? .72 * Math.sin(i * 2 * Math.PI / count), id: String(i), gen: false,
  }))
  const baseline = { pos: Object.fromEntries(points.map(p => [p.id, { x: p.x, y: p.y }])), lines: g.state.ley.lines }
  return leyStrategyCandidates(g, points, baseline).map(candidate => ({
    layout: { id: candidate.id, pts: points.map(p => candidate.layout.pos[p.id]), lines: candidate.layout.lines },
    multiplier: candidate.multipliers,
  }))
}

export function growthPolicy(config: StrategyConfig, objective?: (g: Game) => Rates, extraAmps?: (g: Game) => SigilDoc[]) {
  let geometryKey = '', amps: Amp[] = [], lastSignature = '', nextSearch = 0
  const ampIds = new Map<string, string>()
  let chosen: GrowthPlan | undefined
  let supply: { id:string; plan:GrowthPlan; seconds:Decimal }[]=[]
  return (g: Game) => {
    const main = Object.values(g.state.designs).find(d => d.name === 'sim')
    if (!main) return
    const leyChoices = chooseLey(g), ctx = g.ctx()
    const key = JSON.stringify([ctx.capacity, ctx.precision, ctx.symCap, ctx.junctionCap, ctx.ins, g.state.ward, g.state.rules,
      g.modifiers().filter(m => m.stat.startsWith('tune.')), g.hasResearch('r.amplifier'), g.hasResearch('r.ray')])
    if (key !== geometryKey) {
      geometryKey = key; amps = []
      if (g.hasResearch('r.amplifier')) {
        const variants: { n: number; leads: number; text: string }[] = []
        for (const n of [...new Set([...config.amplifierCircles, Math.floor(ctx.capacity), Math.ceil(ctx.capacity)])])
          for (const leads of g.hasResearch('r.ray') ? [0, 12, 24] : [0]) variants.push({ n, leads, text: '' })
        if (ctx.ins) {
          const slots = Math.min(72, ctx.ins.slots)
          const word = (open: string, mid: string, close: string, n: number) => n >= 3 ? open + mid.repeat(n - 2) + close : open.repeat(n)
          for (const cap of [0, 3, 6, 12, 24].filter(n => n <= slots)) {
            const text = `${word('T', 'U', 'W', slots - cap)} ${word('X', 'Y', 'Z', cap)}`.trim()
            const capacity = g.analyzeDoc(circleAmp(1, 0, text)).capacity
            for (const n of [...new Set([Math.floor(capacity), Math.ceil(capacity)])]) variants.push({ n, leads: 0, text })
          }
        }
        const options = variants.filter(v => v.n > 0).map(v => {
          const name = JSON.stringify(v); let id = ampIds.get(name)
          if (!id) {
            id = Object.values(g.state.designs).find(d => d.name === `growth amp ${name}`)?.id
              ?? g.createDesign(`growth amp ${name}`, circleAmp(v.n, v.leads, v.text))
            ampIds.set(name, id)
          }
          return { id, analysis: g.analysisFor(id)! }
        })
        for (const doc of extraAmps?.(g) ?? []) {
          const name = JSON.stringify(doc); let id = ampIds.get(name)
          if (!id) { id = g.createDesign('growth structure amplifier', doc); ampIds.set(name, id) }
          options.push({ id, analysis: g.analysisFor(id)! })
        }
        amps = options.filter((a, i) => a.analysis.kind === 'amplifier' && !options.some((b, j) => i !== j &&
          b.analysis.m >= a.analysis.m && b.analysis.T >= a.analysis.T && (b.analysis.m > a.analysis.m || b.analysis.T > a.analysis.T || j < i)))
      }
    }
    // Once per chapter, demonstrate Desargues with ten actual active facilities.
    // This is a configuration task, not a uniform-multiplier production estimate.
    const desargues = desarguesLayout()
    if (g.state.ward === 5 && g.leyOpen() && !g.state.flags['ability.ley'] && g.slotsMax() >= desargues.pts.length
      && g.leyCtx().maxLines >= desargues.lines.length && amps.length) {
      const plan: GrowthPlan = { main: 3, aether: 0, mainAmps: g.slotsMax() - 3, aetherAmps: 0,
        mainDesign: main.id, ampDesign: amps[0].id, insight: .45, bank: .1, eta: new Decimal(0), rates: {} }
      const bp = growthBlueprint(g, plan), facilities = bp.nodes.filter(n => R.nodes.must(n.type).usesSlot)
      g.setBlueprint(bp)
      g.setLey({ pos: Object.fromEntries(facilities.map((n, i) => [n.id, desargues.pts[i % desargues.pts.length]])), lines: desargues.lines })
      g.canAdvanceWard(); g.checkUnlocks()
      if (g.state.flags['ability.ley']) return
    }
    const goal = nextGrowthResearch(g, config.decisionSeconds), requested = objective?.(g) ?? (goal ? g.researchCost(goal.id) : { mana: g.upgradeCost('u.condense').max(100) })
    const cost = objective || (g as Game & {pricingProbe?:boolean}).pricingProbe ? requested : g.supplyGoalCost(g.settlementFundingCost(requested) ?? requested)
    const insightSource = Object.values(g.state.designs).find(d => d.name === 'audit insight source' &&
      d.doc.shapes.every(s => s.guide || g.isUnlocked('prim', s.prim)))
    const resourceSources = Object.values(g.state.designs).filter(d => d.name.startsWith('audit resource source ') &&
      d.doc.shapes.every(s => s.guide || g.isUnlocked('prim', s.prim)))
    const signature = JSON.stringify([key, g.slotsMax(), main.id, main.rev, g.state.designs['el-aether']?.rev,
      insightSource?.id, insightSource?.rev,
      resourceSources.map(d => [d.id, d.rev]),
      goal?.id, cost, Object.keys(cost).map(id => need(g, cost, id).gt(0)),
      ['output.mul', 'aether.mul', 'ampT.mul', 'amp.chain', 'amp.efficiency', 'amp.fullDepth', 'amp.follow', 'ley.lens', 'insight.mul', 'condense.mul', ...ELEMENTS.map(e => `${e}.mul`)].map(id => g.stats.getD(id).toString()), leyChoices])
    if (!chosen || signature !== lastSignature || g.state.life.playTime >= nextSearch) {
      lastSignature = signature; nextSearch = g.state.life.playTime + config.decisionSeconds
      const m = source(g, main.id, 1), e = g.state.designs['el-aether'] ? source(g, 'el-aether', 1) : undefined
      const bank = g.hasResearch('r.splitter') ? (Object.keys(cost).some(id => !['mana', 'insight', 'aether'].includes(id)) ? .4 : .1) : 0
      const banked = (s: Source) => delivery(g, s.flow, bank, 0, g.hasResearch('r.fusion'))
      const mainMaterials = banked(m)
      const missing = R.upgrades.all().filter(u => u.visible(g.state) && !g.upgradeMaxed(u.id) && !['mana', 'insight', 'aether', 'crown', 'seal', 'stardust'].includes(u.currency)
        && (g.state.upgrades[u.id] ?? 0) < (g.state.flags[`rebuild.${u.id}`] ?? 0) && (mainMaterials[u.currency] ?? new Decimal(0)).eq(0)).map(u => u.currency)
      for (const id of Object.keys(cost)) if (!['mana', 'insight', 'aether'].includes(id) && need(g, cost, id).gt(0) && (mainMaterials[id] ?? new Decimal(0)).eq(0)) missing.push(id)
      const alternatives = Object.values(g.state.designs).filter(d => (d.name === 'audit candidate' || resourceSources.includes(d)) && d.doc.shapes.every(s => s.guide || g.isUnlocked('prim', s.prim)))
        .map(d => source(g, d.id, 1)).filter(s => s.analysis.kind === 'generator' && missing.every(id => (banked(s)[id] ?? new Decimal(0)).gt(0)))
        .sort((a, b) => {
          if (!missing.length) return total(b.flow).cmp(total(a.flow))
          const seconds = (s: Source) => missing.reduce((eta, id) => eta.max(need(g, cost, id).max(1).div(banked(s)[id])), new Decimal(0))
          return seconds(a).cmp(seconds(b)) || total(b.flow).cmp(total(a.flow))
        })
      const material = missing.length && g.slotsMax() > 1 ? alternatives[0] : undefined
      const minimumGenerators = g.state.ward === 5 && !g.state.flags['ability.ley'] ? 3 : 1
      const minimumMain = material || Object.keys(cost).some(id => id !== 'aether' && need(g, cost, id).gt(0)) ? 1 : 0
      const flows = new Set<string>()
      const sources = [m, ...(insightSource ? [source(g, insightSource.id, 1)] : []),
        ...(!material && alternatives.length ? [alternatives[0]] : [])]
        .filter(s => {
          if (s.analysis.kind !== 'generator') return false
          // Identical delivered channels have identical physical search cells.
          const flow = JSON.stringify(s.flow)
          if (flows.has(flow)) return false
          flows.add(flow); return true
        })
      const bestPlan = (bill: Rates, minMain: number, useStock = true, manaReserve = .1) => {
        let best: GrowthPlan | undefined
        for (const ley of leyChoices) for (const candidate of minMain === 0 && Object.keys(bill).every(id => id === 'aether') ? [m] : sources) {
          const plan = searchGrowthPlan(g, candidate, e, amps, bill, ley.multiplier, minMain, bank, material,
            minimumGenerators, useStock, manaReserve)
          if (!best || plan.eta.lt(best.eta)) best = { ...plan, ley: ley.layout }
        }
        return best!
      }
      chosen = bestPlan(cost, minimumMain)
      // A full serial chain can be shared in time. Comparing only simultaneous
      // branches misses the exponential benefit of funding one currency, then
      // reconnecting the same amplifier budget to the other source.
      const phases = Object.keys(cost).filter(id => need(g, cost, id).gt(0)).map(id => {
        const missing = need(g,cost,id)
        const plan = bestPlan({ [id]: missing.max(cost[id]).max(1) }, id === 'aether' && !material ? 0 : 1,
          false, objective || (g as Game & {pricingProbe?:boolean}).pricingProbe ? 0 : .1)
        const rate=plan.rates[id]??new Decimal(0)
        return { id, plan, seconds: missing.eq(0)?new Decimal(0):rate.gt(0)?missing.div(rate):new Decimal(Infinity) }
      })
      supply=phases
      const sequential = phases.reduce((sum,p)=>sum.add(p.seconds),new Decimal(0))
      if (phases.length > 1 && sequential.lt(chosen.eta)) {
        const active=phases.find(p=>p.id===g.state.automation.supplyCurrency && p.seconds.gt(0))
        chosen=(active??[...phases].sort((a,b)=>b.seconds.cmp(a.seconds))[0]).plan
      }
      // A reachable constellation is a real early-game growth goal. Research
      // allocation must not starve the first reforge of all ordinary production.
      if (g.state.ward === 1) {
        const star = R.stars.all().filter(s => g.starReady(s.id) && g.starCurrency(s.id) === 'stardust')
          .sort((a, b) => g.starCost(a.id).cmp(g.starCost(b.id)))[0]
        if (star) {
          const layer = R.prestige.must('reforge')
          const amount = layer.amountForGain!(g.state, g.stats, g.starCost(star.id).sub(g.state.res.stardust).max(1), g.crystallizationFactor())
          if (amount.gt(g.state.run.manaTotal)) {
            const resetCost = { mana: g.state.res.mana.add(amount.sub(g.state.run.manaTotal)) }
            const resetPlan = bestPlan(resetCost, 1)
            if (resetPlan.eta.lt(chosen.eta)) chosen = resetPlan
          }
        }
      }
    }
    const materialize=(plan:GrowthPlan)=> {
      const bp=growthBlueprint(g,plan)
      let state:LeyState={pos:{},lines:[]}
      if (plan.ley) {
        state={pos:{},lines:plan.ley.lines}
        bp.nodes.filter(n => R.nodes.must(n.type).usesSlot).forEach((node, i) => { state.pos[node.id] = plan.ley!.pts[i] })
      }
      return {bp,state}
    }
    const {bp,state}=materialize(chosen)
    g.setBlueprint(bp); g.setLey(state)
    if (g.state.ward>=3 && !(g as Game & {pricingProbe?:boolean}).pricingProbe) {
      for (const phase of supply) {
        const {bp,state}=materialize(phase.plan)
        const existing=g.state.supplyPlans[phase.id]
        if (!existing || JSON.stringify([existing.blueprint,existing.ley])!==JSON.stringify([bp,state]))
          g.saveSupplyPlan(phase.id,`模拟供给 ${phase.id}`,bp,state)
      }
      g.state.automation.supply=true
    }
    if (g.state.ward === 5) g.canAdvanceWard()
    // Every winning prediction is checked against the ordinary game flow solver.
    for (const id of ['mana', 'insight', 'aether']) {
      const actual = g.rate(id), expected = chosen.rates[id] ?? new Decimal(0)
      // Aether passes into storage; its resource definition has zero mana condensation.
      const correction = id === 'mana' ? expected.add(chosen.rates.aether.mul(R.resources.must('aether').condense ?? 1).mul(g.stats.getD('condense.mul'))) : expected
      const error = actual.sub(correction).abs().div(actual.abs().max(1)).toNumber()
      if (error > 1e-7) throw new Error(`Growth prediction ${id}: ${actual} != ${correction} (${error}); ${JSON.stringify({ chosen,
        ctx: [g.ctx().capacity, g.ctx().wardTier], ley: g.leyOpen() ? g.ley().mul : {} })}`)
    }
  }
}
