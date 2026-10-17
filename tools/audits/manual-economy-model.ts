/** Independent, static design audit. Never imports the campaign strategy or flow solver. */
import Decimal from 'break_eternity.js'
export { Decimal }
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc, ELEMENTS, type SigilDoc, type SigilAnalysis } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { BAL } from '../../src/content/economy/balance'
import { FUSION_RECIPES } from '../../src/core/elements'
import type { Blueprint, BPNode } from '../../src/core/graph/types'
import type { LeyState } from '../../src/core/ley/ley'
import type { ProductionShape, SigilEconomy } from '../../src/core/sigil/economy'

const HISTORY = Symbol('independent amplifier history')
export type DFlow = Record<string, Decimal> & { [HISTORY]?: Map<number, DFlow> }
const P = Math.PI, PHI = (1 + Math.sqrt(5)) / 2
const zero = (): DFlow => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)]))
const sum = (f: DFlow) => Object.values(f).reduce((a, b) => a.add(b), new Decimal(0))
const rawScale = (f: DFlow, k: Decimal | number): DFlow => Object.fromEntries(ELEMENTS.map(e => [e, f[e].mul(k)]))
const rawMerge = (a: DFlow, b: DFlow): DFlow => Object.fromEntries(ELEMENTS.map(e => [e, a[e].add(b[e])]))
const history = (f: DFlow) => f[HISTORY] ?? new Map([[0, f]])
const assembled = (layers: Map<number, DFlow>): DFlow => {
  const kept = new Map([...layers].filter(([, f]) => ELEMENTS.some(e => f[e].gt(0))))
  const flow = [...kept.values()].reduce(rawMerge, zero())
  if ([...kept.keys()].some(n => n > 0)) flow[HISTORY] = kept
  return flow
}
const scaled = (f: DFlow, k: Decimal | number): DFlow => f[HISTORY]
  ? assembled(new Map([...history(f)].map(([n, part]) => [n, rawScale(part, k)]))) : rawScale(f, k)
const merged = (a: DFlow, b: DFlow): DFlow => {
  if (!a[HISTORY] && !b[HISTORY]) return rawMerge(a, b)
  const layers = new Map(history(a))
  for (const [n, part] of history(b)) layers.set(n, rawMerge(layers.get(n) ?? zero(), part))
  return assembled(layers)
}
const oneElement = (f: DFlow, e: string): DFlow => assembled(new Map([...history(f)].map(([n, part]) => [n, { ...zero(), [e]: part[e] }])))
function fused(f: DFlow, a: string, b: string, product: string, multiplier: Decimal): DFlow {
  const used = f[a].min(f[b])
  if (!used.gt(0)) return f
  let seenA = new Decimal(0), seenB = new Decimal(0), paired = new Decimal(0)
  const layers = new Map<number, DFlow>()
  for (const [depth, part] of [...history(f)].sort(([x], [y]) => x - y)) {
    const ua = part[a].mul(used).div(f[a]), ub = part[b].mul(used).div(f[b])
    seenA = seenA.add(ua); seenB = seenB.add(ub)
    const next = seenA.min(seenB)
    layers.set(depth, { ...part, [a]: part[a].sub(ua).max(0), [b]: part[b].sub(ub).max(0),
      [product]: part[product].add(next.sub(paired).max(0).mul(multiplier)) })
    paired = next
  }
  return assembled(layers)
}
const put = (d: SigilDoc, prim: string, p: Record<string, number>) => addShape(d, prim, p).doc
const circle = (d: SigilDoc, r: number, cx = 0, cy = 0) => put(d, 'circle', { cx, cy, r })
const poly = (d: SigilDoc, prim: string, r: number, rot = P / 2, cx = 0, cy = 0) => put(d, prim, { cx, cy, R: r, rot })

/** Shared incircle/circumcircle at dyadic radii, with real, distinct triangle pairs. */
export function fireStack(depth: number, q = .5, copies = 1, outer = .94, minimum = .025) {
  let d = emptyDoc(); const rings = new Set<number>()
  for (let j = 0; j < depth; j++) {
    const r = outer * q ** j
    if (r < minimum) break
    for (let k = 0; k < 2 * copies; k++) d = poly(d, 'tri', r, P / 2 + k * P / (3 * copies))
    for (const radius of [r, r / 2]) {
      const key = Math.round(radius * 1e9)
      if (radius >= .01 && !rings.has(key)) { d = circle(d, radius); rings.add(key) }
    }
  }
  return d
}

/** The star's inner pentagon is rotated 36 degrees and has radius R / phi^2. */
export function goldenStack(depth: number, ratio = 1 / PHI, inner = true, leads = 0) {
  let d = emptyDoc(); const rings = new Set<number>()
  for (let j = 0; j < depth; j++) {
    const r = .94 * ratio ** j
    if (r < .035) break
    d = poly(d, 'pent', r)
    d = put(d, 'star', { cx: 0, cy: 0, R: r, rot: P / 2, n: 5, k: 2 })
    const rs = [r, r * Math.cos(P / 5)]
    if (inner && r / PHI ** 2 >= .025) {
      d = poly(d, 'pent', r / PHI ** 2, P / 2 + P / 5)
      rs.push(r / PHI ** 2, r / PHI ** 2 * Math.cos(P / 5))
    }
    for (const cr of rs) {
      const key = Math.round(cr * 1e9)
      if (!rings.has(key)) { d = circle(d, cr); rings.add(key) }
    }
  }
  return addLeads(d, leads)
}

function addLeads(d: SigilDoc, n: number) {
  for (let i = 0; i < n; i++) d = put(d, 'ray', { x: 0, y: 0, a: P / 2 + i * 2 * P / n })
  return d
}

export function roseChambers(n: number, pent = false) {
  let d = put(emptyDoc(), 'rose', { cx: 0, cy: 0, R: .98, n, rot: P / 2 })
  for (let i = 0; i < n; i++) {
    const a = P / 2 + i * 2 * P / n, x = .67 * Math.cos(a), y = .67 * Math.sin(a)
    const r = .30 / n, sides = pent ? 5 : 3
    d = poly(d, pent ? 'pent' : 'tri', r, a, x, y)
    d = circle(d, r, x, y); d = circle(d, r * Math.cos(P / sides), x, y)
    if (pent) d = put(d, 'star', { cx: x, cy: y, R: r, rot: a, n: 5, k: 2 })
  }
  return addLeads(d, n * 2)
}

/** Equal circles form an actual lens; the enclosed cores carry the vesica multiplier. */
export function lensStack() {
  let d = fireStack(5, 1 / Math.SQRT2, 1, .30)
  d = circle(d, .64, -.32); d = circle(d, .64, .32)
  return addLeads(d, 12)
}

/** Rational line lattice: distinct bases are spaced by half the apex spacing.
 * Opposite slopes meet at y=(A+D)/2; other triangle bases pass through those points. */
export function latticeTriangles(down = 5) {
  let d = emptyDoc()
  for (const [direction, count] of [[1, 4], [-1, down]]) for (let j = 0; j < count; j++) {
    const apex = direction * (.4 + .1 * j), base = direction * (-.2 + .05 * j), h = Math.abs(apex - base)
    d = put(d, 'itri', { ax: 0, ay: apex, rot: -direction * P / 2, h, w: .75 * h })
  }
  return addLeads(d, 24)
}

export function circleAmp(n: number, leads = 0, text = '') {
  let d = emptyDoc()
  for (let i = 0; i < n; i++) d = circle(d, .10 + .88 * i / Math.max(1, n - 1))
  d = addLeads(d, leads)
  if (text) d.ins = { text: text.slice(0, 72) }
  return d
}

export function nestedFrame(g: Game, child: SigilDoc, r = .82) {
  const id = g.createDesign('手工：嵌套子阵', child)
  let d = fireStack(1, .5, 1, .18)
  d = circle(d, r)
  return put(d, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r, rot: 0 })
}

/** Distinct root works; each assignment is carried by its actual method, not its name. */
export function manualWorks(g: Game) {
  return [
    { name: '内切共圆六芒', doc: fireStack(5, .5, 2) },
    { name: '黄金同心和声', doc: goldenStack(7) },
    { name: '双圆透镜围核', doc: lensStack() },
    { name: '六重对称嵌套', doc: addLeads(nestedFrame(g, fireStack(5, .5, 1)), 12) },
    { name: '十二瓣独室玫瑰', doc: roseChambers(12) },
    { name: '八重整数格交汇', doc: latticeTriangles(4) },
    { name: '九重整数格室利衍图', doc: latticeTriangles(5) },
  ]
}

export function manualFamilies(g: Game) {
  const pool: { name: string; doc: SigilDoc }[] = []
  for (const depth of [1, 2, 3, 4, 5, 7]) for (const copies of [1, 2])
    pool.push({ name: `共圆六芒 ${depth} 层/${copies} 组`, doc: fireStack(depth, depth <= 5 ? .5 : 1 / Math.SQRT2, copies) })
  if (g.hasResearch('r.pent') && g.hasResearch('r.star')) for (const n of [1, 2, 3, 5, 7])
    pool.push({ name: `黄金五角 ${n} 层`, doc: goldenStack(n) })
  if (g.hasResearch('r.rose')) for (const n of [3, 6, 12]) {
    pool.push({ name: `玫瑰独室 ${n}`, doc: roseChambers(n) })
    if (g.hasResearch('r.pent')) pool.push({ name: `玄质玫瑰独室 ${n}`, doc: roseChambers(n, true) })
  }
  if (g.hasResearch('r.itri')) pool.push({ name: '九重整数格同轴三角形', doc: latticeTriangles() })
  if (g.hasResearch('r.sub')) {
    pool.push({ name: '六重同调中心子阵', doc: nestedFrame(g, fireStack(4)) })
    if (g.hasResearch('r.pent')) pool.push({ name: '黄金中心子阵', doc: nestedFrame(g, goldenStack(5)) })
  }
  const legal = pool.filter(c => c.doc.shapes.every(s => g.isUnlocked('prim', s.prim)))
  return legal.flatMap(c => {
    const result = [c]
    if (g.ctx().ins) for (const word of ['ABC ', 'QRS ', 'XYZ ']) result.push({ name: `${c.name}／${word.trim()}`, doc: { ...c.doc, ins: { text: word.repeat(12).slice(0, 72) } } })
    return result
  })
}

export function manualAmps(g: Game) {
  if (!g.hasResearch('r.amplifier')) return []
  const c = g.ctx().capacity
  const sizes = [...new Set([4, 12, 32, Math.floor(c / 2), Math.floor(c), Math.ceil(c), Math.ceil(c * 1.5)].filter(n => n > 0))]
  const out = sizes.map(n => ({ name: `同心 ${n} 圆`, doc: circleAmp(n) }))
  if (g.hasResearch('r.ray')) for (const leads of [6, 12, 24]) for (const n of [12, 32])
    out.push({ name: `${n} 圆/${leads} 导线`, doc: circleAmp(n, leads) })
  if (g.ctx().ins) for (const n of [Math.floor(c), Math.ceil(c * 1.5)]) for (const word of ['TUVW ', 'XYZ '])
    out.push({ name: `同心 ${n} 圆／${word.trim()}`, doc: circleAmp(n, 0, word.repeat(12)) })
  if (g.ctx().ins) {
    const slots = Math.min(72, g.ctx().ins!.slots)
    for (const capacityGlyphs of [0, 3, 6, 9, 12, 18, 24]) {
      if (capacityGlyphs > slots) continue
      const ampCount = slots - capacityGlyphs
      const word = (open: string, mid: string, close: string, count: number) => count >= 3 ? open + mid.repeat(count - 2) + close : open.repeat(count)
      const text = `${word('T', 'U', 'W', ampCount)} ${word('X', 'Y', 'Z', capacityGlyphs)}`.trim()
      const effective = g.analyzeDoc(circleAmp(1, 0, text)).capacity
      for (const n of [...new Set([Math.floor(effective), Math.ceil(effective)])])
        out.push({ name: `同心 ${n} 圆／放大 ${ampCount}+承载 ${capacityGlyphs}`, doc: circleAmp(n, 0, text) })
    }
  }
  return out
}

/** Candidates use the same settled source as installed designs. Geometry and
 * settlement come from Game; routing, amplification and delivery remain the
 * independent formulas below and never call the native flow solver. */
export function productionAnalysis(g: Game, doc: SigilDoc, selfId?: string): SigilAnalysis & { economy: SigilEconomy } {
  const analysis = g.analyzeDoc(doc, selfId), economy = g.economicForDoc(doc, selfId)
  if (!economy) throw new Error('Cannot settle audit candidate')
  return { ...analysis, economy }
}

/** Actual resource amounts, deliberately independent of normalized engine flow units. */
export function physicalGenerator(g: Game, a: SigilAnalysis | ProductionShape, ley = 1): DFlow {
  const out = zero()
  const economic = 'economy' in a ? a.economy : undefined
  const resonance = new Decimal(economic?.geometricFour ?? a.geometricFour).div(10).add(1).log2().mul(Math.max(0, g.stats.get('k') - 1)).add(1)
  for (const e of ELEMENTS) out[e] = new Decimal(economic?.output[e] ?? a.output[e]).mul(ley).mul(e === 'aether'
    ? g.stats.getD('aether.mul') : g.stats.getD('output.mul').mul(g.stats.getD(`${e}.mul`)).mul(resonance))
  return out
}

export function amplify(g: Game, f: DFlow, a: Pick<SigilAnalysis, 'T' | 'm'> & { economy?: Pick<SigilEconomy, 'paint'> }, ley = 1) {
  const baseCapacity = g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(a.T)
  const coating = a.economy?.paint?.amplifier
  const K = baseCapacity.mul(coating?.capacity ?? 1)
  const limit = Math.max(1, Math.floor(g.stats.get('amp.chain')))
  const eligible = [...history(f)].filter(([depth]) => depth < limit)
  const pool = eligible.reduce((total, [, part]) => rawMerge(total, part), zero()), input = sum(pool)
  const multiplier = a.m * ley - 1
  const extraFollow = (coating?.follow ?? 0) / Math.max(1, multiplier)
  const follow = g.stats.get('amp.follow')
  const fullDepth = R.stats.has('amp.fullDepth') ? g.stats.get('amp.fullDepth') : limit
  const efficiency = R.stats.has('amp.efficiency') ? g.stats.get('amp.efficiency') : 1
  const fraction = input.gt(0) ? baseCapacity.div(input).min(1) : new Decimal(0)
  const channels = ELEMENTS.map(e => {
    const base = follow > 0 ? pool[e].min(baseCapacity.add(pool[e].mul(follow))) : pool[e].mul(fraction)
    return { e, base, remaining: pool[e].sub(base).max(0) }
  })
  const remaining = channels.reduce((n, c) => n.add(c.remaining), new Decimal(0))
  const extra = K.sub(baseCapacity).add(input.mul(extraFollow))
  const extraFraction = remaining.gt(0) ? extra.div(remaining).clamp(0, 1) : new Decimal(0)
  const gains = Object.fromEntries(channels.map(({ e, base, remaining }) => [e, pool[e].gt(0)
    ? pool[e].add(base.add(remaining.mul(extraFraction)).mul(multiplier)).div(pool[e]) : new Decimal(1)]))
  const layers = new Map([...history(f)].filter(([depth]) => depth >= limit))
  for (const [depth, part] of eligible) {
    const retained = Math.pow(efficiency, Math.max(0, depth + 1 - fullDepth))
    const next = Object.fromEntries(ELEMENTS.map(e => [e, part[e].mul(gains[e].pow(retained))]))
    layers.set(depth + 1, rawMerge(layers.get(depth + 1) ?? zero(), next))
  }
  const flow = assembled(layers), totalInput = sum(f)
  return { flow, input: totalInput, capacity: K, multiplier: totalInput.gt(0) ? sum(flow).div(totalInput) : new Decimal(1) }
}

function altar(g: Game, f: DFlow) {
  const kinds = ELEMENTS.filter(e => f[e].gt('1e-9')).length
  return sum(f).mul(BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1))).mul(g.stats.getD('insight.mul'))
}
function condenser(g: Game, f: DFlow) {
  return ELEMENTS.reduce((r, e) => r.add(f[e].mul(R.resources.must(e).condense ?? 1)), new Decimal(0)).mul(g.stats.getD('condense.mul'))
}

/** Independent stoichiometry, keeping each product at the deepest consumed
 * ingredient. Used to compare all legal raw and secondary fusion routes. */
export function recipeFlow(g:Game,f:DFlow,entry:typeof FUSION_RECIPES[number]):DFlow {
  const batches=entry.ingredients.reduce((n,x)=>Decimal.min(n,f[x.element].div(x.amount)),new Decimal(Infinity))
  if(!batches.gt(0))return f
  const consumed=entry.ingredients.map(()=>new Decimal(0)),layers=new Map<number,DFlow>()
  const multiplier=new Decimal(entry.yield*(entry.ingredients.length===2?2*BAL.ch2.fusionRatio:1))
    .mul(g.stats.getD('fusion.mul')).mul(g.stats.getD(entry.product+'.mul'))
  let already=new Decimal(0)
  for(const [depth,part]of [...history(f)].sort(([a],[b])=>a-b)){
    const out={...part}
    entry.ingredients.forEach((x,i)=>{
      const amount=part[x.element].mul(batches.mul(x.amount).div(f[x.element]))
      consumed[i]=consumed[i].add(amount.div(x.amount));out[x.element]=part[x.element].sub(amount).max(0)
    })
    const total=consumed.reduce((n,x)=>Decimal.min(n,x),new Decimal(Infinity))
    out[entry.product]=part[entry.product].add(total.sub(already).max(0).mul(multiplier))
    already=total;layers.set(depth,out)
  }
  return assembled(layers)
}

/** A separate DAG evaluation is also used on the untouched simulator checkpoint. */
export function independentProduction(g: Game): Record<string, Decimal> {
  const bp = g.state.blueprint, incoming = new Map<string, DFlow>(), result: Record<string, Decimal> = {}
  const add = (id: string, v: Decimal) => { result[id] = (result[id] ?? new Decimal(0)).add(v) }
  const active = g.activeSigilNodes(), done = new Set<string>()
  for (let pass = 0; pass < bp.nodes.length; pass++) for (const n of bp.nodes) {
    if (done.has(n.id) || bp.links.some(l => l.to === n.id && !done.has(l.from))) continue
    done.add(n.id)
    if (R.nodes.must(n.type).usesSlot && !active.has(n.id)) continue
    const f = incoming.get(n.id) ?? zero(), output: Record<string, DFlow> = {}
    if (n.type === 'sigil') {
      const a = g.productionShape(n.design!)
      if (!a) continue
      const ley = g.leyOpen() ? g.ley().mul[n.id] ?? 1 : 1
      if (a.kind === 'generator') {
        const gen = physicalGenerator(g, a, ley)
        if (n.cfg?.combined === 1) output.out = gen
        else for (const e of ELEMENTS) if (gen[e].gt(0)) { output[e] = zero(); output[e][e] = gen[e] }
      } else {
        const x = g.hasResearch('r.amplifier') ? amplify(g, f, a, g.stats.get('ley.lens') >= 1 ? ley : 1).flow : f
        if (n.cfg?.separate === 1) for (const e of ELEMENTS) { output[e] = oneElement(x, e) }
        else output.out = x
      }
    } else if (n.type === 'splitter') {
      const count = Math.max(2, Math.min(g.stats.get('routing.ports') >= 6 ? 6 : 3, n.cfg?.n ?? 2))
      const weights = Array.from({ length: count }, (_, i) => Math.max(0, n.cfg?.[`w${i + 1}`] ?? 1)), total = weights.reduce((x, y) => x + y, 0) || 1
      weights.forEach((w, i) => { output[`o${i + 1}`] = scaled(f, w / total) })
    } else if (n.type === 'merger') {
      if (n.cfg?.separate === 1) for (const e of ELEMENTS) { output[e] = oneElement(f, e) }
      else output.out = f
    } else if (n.type === 'fusion') {
      const names = ['steam', 'magma', 'thunder', 'dust'], pairs = [['fire', 'water'], ['fire', 'earth'], ['wind', 'water'], ['earth', 'wind']]
      const i = Math.max(0, Math.min(FUSION_RECIPES.length-1, n.cfg?.recipe ?? 0)),entry=FUSION_RECIPES[i]
      if(i<4){
        const [a,b]=pairs[i]
        output.out = fused(f, a, b, names[i], new Decimal(2 * BAL.ch2.fusionRatio).mul(g.stats.getD('fusion.mul')).mul(g.stats.getD(`${names[i]}.mul`)))
      }else if(entry.research&&!g.hasResearch(entry.research))output.out=f
      else output.out=recipeFlow(g,f,entry)
    } else if (n.type === 'condenser') { add('mana', condenser(g, f)); add('aether', f.aether) }
    else if (n.type === 'altar') add('insight', altar(g, f))
    else throw new Error(`Independent formula missing node ${n.type}`)
    for (const [port, x] of Object.entries(output)) {
      const link = bp.links.find(l => l.from === n.id && l.fromPort === port)
      if (link) incoming.set(link.to, merged(incoming.get(link.to) ?? zero(), x))
      else for (const e of ELEMENTS) add(e, x[e])
    }
  }
  return result
}

export interface Plan { main: number; aether: number; mainAmps: number; aetherAmps: number; share: number; amp: string }
export function planRates(g: Game, mg: DFlow, ag: DFlow, a: ReturnType<Game['analyzeDoc']> | undefined, p: Plan) {
  let m = merged(scaled(mg, p.main), scaled(ag, p.aether)), ether = zero()
  ether = oneElement(m, 'aether'); m = assembled(new Map([...history(m)].map(([n, part]) => [n, { ...part, aether: new Decimal(0) }])))
  if (a) {
    for (let j = 0; j < p.mainAmps; j++) m = amplify(g, m, a).flow
    for (let j = 0; j < p.aetherAmps; j++) ether = amplify(g, ether, a).flow
  }
  return { mana: condenser(g, m).mul(1 - p.share), insight: altar(g, m).mul(p.share), aether: ether.aether }
}

export function planChain(g: Game, main: SigilAnalysis, ether: SigilAnalysis | undefined, amp: SigilAnalysis | undefined, p: Plan, ley = 1) {
  const mg = physicalGenerator(g, main, ley), ag = ether ? physicalGenerator(g, ether, ley) : zero()
  const ordinary = merged(scaled(mg, p.main), scaled(ag, p.aether)), aether = zero()
  aether.aether = ordinary.aether; ordinary.aether = new Decimal(0)
  const trace = (input: DFlow, count: number) => {
    let flow = input
    return Array.from({ length: count }, () => {
      const r = amplify(g, flow, amp!, g.stats.get('ley.lens') >= 1 ? ley : 1); flow = r.flow
      return { input: r.input.toString(), capacity: r.capacity.toString(), utilization: r.input.div(r.capacity).toString(),
        multiplier: r.multiplier.toString(), output: sum(flow).toString() }
    })
  }
  return { main: trace(ordinary, p.mainAmps), aether: trace(aether, p.aetherAmps) }
}

export function fastestPlan(g: Game, main: ReturnType<Game['analyzeDoc']>, aether: ReturnType<Game['analyzeDoc']> | undefined,
  amps: { name: string; a: ReturnType<Game['analyzeDoc']> }[], cost: Record<string, Decimal>, useStock = true, maxInsightShare = .9, ley = 1) {
  const S = g.slotsMax(), mg = physicalGenerator(g, main, ley), ag = aether ? physicalGenerator(g, aether, ley) : zero()
  const amplifierLey = g.stats.get('ley.lens') >= 1 ? ley : 1
  const need = (id: string) => (cost[id] ?? new Decimal(0)).sub(useStock ? g.state.res[id] ?? 0 : 0).max(0)
  const pool = [{ name: '无放大器', a: undefined }, ...amps]
  // Prefixes implement the same hand recurrence once per source count, not per allocation.
  const prefixes = pool.map(amp => Array.from({ length: S + 1 }, (_, m) => Array.from({ length: S + 1 - m }, (_, e) => {
    let f = merged(scaled(mg, m), scaled(ag, e)), af = zero()
    af.aether = f.aether; f.aether = new Decimal(0)
    const mf = [f], ef = [af]
    for (let j = 1; j <= S; j++) {
      mf.push(amp.a ? amplify(g, mf[j - 1], amp.a, amplifierLey).flow : mf[j - 1])
      ef.push(amp.a ? amplify(g, ef[j - 1], amp.a, amplifierLey).flow : ef[j - 1])
    }
    return { mf: mf.map(v => ({ mana: condenser(g, v), insight: altar(g, v) })), ef: ef.map(v => v.aether) }
  })))
  let best: { p: Plan; rates: ReturnType<typeof planRates>; seconds: number; eta: Decimal } | undefined
  for (const [ai, amp] of pool.entries()) for (let m = 0; m <= S; m++) for (let e = 0; e <= S - m; e++) {
    if (m + e === 0) continue
    if (e && !aether || need('aether').gt(0) && !e && mg.aether.eq(0)) continue
    const spare = S - m - e
    for (let ma = 0; ma <= spare; ma++) {
      if (!amp.a && spare > 0 || !e && ma < spare) continue
      const p: Plan = { main: m, aether: e, mainAmps: ma, aetherAmps: spare - ma, share: .5, amp: amp.name }
      const pre = prefixes[ai][m][e], mr = pre.mf[ma]
      const r = { mana: mr.mana.mul(.5), insight: mr.insight.mul(.5), aether: pre.ef[spare - ma] }
      const mt = need('mana').div(r.mana.mul(2).max('1e-300')), it = need('insight').div(r.insight.mul(2).max('1e-300'))
      p.share = Math.min(maxInsightShare, mt.add(it).gt(0) ? it.div(mt.add(it)).toNumber() : 0)
      const rates: Record<string, Decimal> & ReturnType<typeof planRates> = { mana: r.mana.mul(2 * (1 - p.share)), insight: r.insight.mul(2 * p.share), aether: r.aether }
      const eta = Object.entries(cost).reduce((wait, [id]) => {
        if (need(id).eq(0)) return wait
        const income = rates[id] ?? new Decimal(0)
        return wait.max(income.gt(0) ? need(id).div(income) : Infinity)
      }, new Decimal(0))
      if (!best || eta.lt(best.eta)) best = { p, rates, seconds: eta.toNumber(), eta }
    }
  }
  return best!
}

/** Independent time-sharing comparison. Each pure phase uses the complete real
 * slot budget; permutations account for useful by-products from earlier phases. */
export function fastestSchedule(g: Game, main: SigilAnalysis, aether: SigilAnalysis | undefined,
  amps: { name: string; a: SigilAnalysis }[], cost: Record<string, Decimal>, ley = 1) {
  const deficits = Object.fromEntries(Object.entries(cost).map(([id,c])=>[id,c.sub(g.state.res[id]??0).max(0)]))
  const phases = Object.entries(deficits).filter(([,n])=>n.gt(0)).map(([id,n])=>({ id,
    plan: fastestPlan(g,main,aether,amps,{[id]:n},false,1,ley) }))
  const permutations = <T,>(xs:T[]):T[][] => xs.length ? xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>i!==j)).map(rest=>[x,...rest])) : [[]]
  let best: {eta:Decimal; phases:{currency:string;seconds:Decimal;plan:Plan;rates:Record<string,Decimal>}[]} | undefined
  for (const order of permutations(phases)) {
    const remaining={...deficits}, schedule=[];let eta=new Decimal(0)
    for (const phase of order) {
      const rate=phase.plan?.rates[phase.id as keyof typeof phase.plan.rates]??new Decimal(0)
      const seconds=remaining[phase.id].eq(0)?new Decimal(0):rate.gt(0)?remaining[phase.id].div(rate):new Decimal(Infinity)
      if (!seconds.isFinite()) { eta=seconds;break }
      const rates:Record<string,Decimal>={...phase.plan.rates}
      for (const id of Object.keys(remaining)) remaining[id]=remaining[id].sub((rates[id]??new Decimal(0)).mul(seconds)).max(0)
      if (seconds.gt(0)) schedule.push({currency:phase.id,seconds,plan:phase.plan.p,rates})
      eta=eta.add(seconds)
    }
    if (!best || eta.lt(best.eta)) best={eta,phases:schedule}
  }
  return best
}

/** Materialize the hand-calculated optimum and check it through ordinary player graph APIs. */
export function installPlan(g: Game, main: string, ether: string | undefined, amp: string | undefined, p: Plan): Blueprint {
  const nodes: BPNode[] = [{ id: 'audit-mana', type: 'condenser', x: 0, y: 0 }, { id: 'audit-insight', type: 'altar', x: 0, y: 1 },
    { id: 'audit-split', type: 'splitter', cfg: { n: 2, w1: 1 - p.share, w2: p.share }, x: 0, y: 2 }]
  const bp: Blueprint = { nodes, links: [] }
  const link = (from: string, port: string, to: string) => bp.links.push({ id: `ml${bp.links.length}`, from, fromPort: port, to, toPort: 'in' })
  let ordinary = 'audit-split', ae = 'audit-mana'
  for (const [prefix, count, branch] of [['mainamp', p.mainAmps, 'm'], ['aetheramp', p.aetherAmps, 'a']] as const) {
    let previous = branch === 'm' ? ordinary : ae
    for (let i = 0; i < count; i++) { const id = `${prefix}${i}`; nodes.push({ id, type: 'sigil', design: amp, x: i, y: 3 }); link(id, 'out', previous); previous = id }
    if (branch === 'm') ordinary = previous; else ae = previous
  }
  for (const [prefix, count, id] of [['maingen', p.main, main], ['aethergen', p.aether, ether]] as const) for (let i = 0; i < count; i++) {
    const node = { id: `${prefix}${i}`, type: 'sigil', design: id, x: i, y: 4 }; nodes.push(node)
    const a = g.analysisFor(id!)!
    for (const e of ELEMENTS) if (a.output[e] > 0) link(node.id, e, e === 'aether' ? ae : ordinary)
  }
  link('audit-split', 'o1', 'audit-mana'); link('audit-split', 'o2', 'audit-insight')
  if (!g.hasResearch('r.splitter')) {
    bp.nodes = nodes.filter(n => !['audit-split', 'audit-insight'].includes(n.id))
    bp.links = bp.links.filter(l => l.from !== 'audit-split').map(l => l.to === 'audit-split' ? { ...l, to: 'audit-mana' } : l)
  }
  g.state.ley = { pos: {}, lines: [] }
  g.setBlueprint(bp)
  return bp
}

/** Place existing physical facilities only. Routing nodes never fabricate ley
 * support; this fixture makes up to n*n distinct sites within the actual budget. */
export function installManualLey(g: Game, n = 5) {
  if (!g.leyOpen()) return undefined
  const bp = g.state.blueprint, layout: LeyState = { pos: {}, lines: [] }
  const points = g.leyPoints()
  // Shared line benefit is independent of amplifier count once it has three
  // real facilities; this makes before/after chain comparisons reproducible.
  points.forEach((point, i) => { layout.pos[point.id] = { x: points.length > 1 ? -.6 + i * 1.2 / (points.length - 1) : 0, y: 0 } })
  const line = (ax: number, ay: number, bx: number, by: number) => layout.lines.push({ id: `ley-${layout.lines.length}`,
    a: { x: ax, y: ay }, b: { x: bx, y: by } })
  // Place the four central incidences first, useful even when the line budget is small.
  line(-.6, 0, .6, 0); line(0, -.6, 0, .6); line(-.6, -.6, .6, .6); line(-.6, .6, .6, -.6)
  for (let j = 0; j < n; j++) {
    const t = -.6 + j * 1.2 / (n - 1)
    if (Math.abs(t) < 1e-9) continue
    line(-.6, t, .6, t); line(t, -.6, t, .6)
  }
  g.setBlueprint(bp); g.setLey(layout)
  return g.ley()
}

export function relativeError(a: Decimal, b: Decimal) { return a.sub(b).abs().div(a.abs().max('1e-300')).toNumber() }
