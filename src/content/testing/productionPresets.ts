import { Game } from '../../core/economy/game'
import type { SupplyPlan } from '../../core/economy/supply'
import type { Blueprint } from '../../core/graph/types'
import { solveBlueprint } from '../../core/graph/solve'
import { R } from '../../core/registry'
import { deserialize, serialize } from '../../core/save/save'
import { addShape } from '../../core/sigil/ops'
import { emptyDoc, FUSED_ELEMENTS, FUSIONS, type BaseElementId, type SigilDoc } from '../../core/sigil/types'
import Decimal from 'break_eternity.js'

type ProductionElement = BaseElementId | 'aether'
const ELEMENT_NAMES: Record<ProductionElement, string> = { fire: '炎', earth: '磐', water: '潮', wind: '岚', aether: '玄' }
const CURRENCY_NAMES: Record<string, string> = { ...ELEMENT_NAMES, mana: '魔力', insight: '灵感', aether: '玄', steam: '汽', magma: '熔', thunder: '霆', dust: '砂' }
const WORDS: Record<ProductionElement, string> = { fire: 'ABC', earth: 'GHI', water: 'DEF', wind: 'KLM', aether: 'QRS' }
const PI = Math.PI
const put = (doc: SigilDoc, prim: string, p: Record<string, number>) => addShape(doc, prim, p).doc
const circle = (doc: SigilDoc, r: number) => put(doc, 'circle', { cx: 0, cy: 0, r })

function leads(doc: SigilDoc, count: number): SigilDoc {
  for (let i = 0; i < count; i++) doc = put(doc, 'ray', { x: 0, y: 0, a: PI / 2 + i * 2 * PI / count })
  return doc
}

function leaf(element: ProductionElement): SigilDoc {
  let doc = emptyDoc()
  const rings = new Set<number>()
  const ring = (r: number) => {
    const key = Math.round(r * 1e9)
    if (!rings.has(key)) { doc = circle(doc, r); rings.add(key) }
  }
  if (element === 'wind') {
    for (let i = 0; i < 12; i++) {
      const a = PI / 2 + i * PI / 6
      doc = put(doc, 'segment', { x1: 0, y1: 0, x2: .94 * Math.cos(a), y2: .94 * Math.sin(a) })
    }
    for (const r of [.94, .94 / Math.SQRT2, .47, .235]) ring(r)
  } else {
    const prim = { fire: 'tri', earth: 'square', water: 'hex', aether: 'pent' }[element]
    const sides = { fire: 3, earth: 4, water: 6, aether: 5 }[element]
    const ratio = { fire: .5, earth: 1 / Math.SQRT2, water: 1 / Math.sqrt(3), aether: 2 / (1 + Math.sqrt(5)) }[element]
    for (let i = 0; i < (element === 'fire' ? 3 : 6); i++) {
      const R = .94 * ratio ** i
      for (const rot of element === 'fire' ? [PI / 2, PI / 2 + PI / 3] : [PI / 2])
        doc = put(doc, prim, { cx: 0, cy: 0, R, rot })
      if (element === 'aether') doc = put(doc, 'star', { cx: 0, cy: 0, R, rot: PI / 2, n: 5, k: 2 })
      ring(R); ring(R * Math.cos(PI / sides))
    }
  }
  return leads(doc, element === 'aether' ? 20 : 24)
}

/** Six disjoint chambers, each with three harmonic copies of a finite child. */
function chamber(child: string, rays = 6): SigilDoc {
  let doc = circle(emptyDoc(), .985)
  doc = put(doc, 'hex', { cx: 0, cy: 0, R: .31, rot: PI / 2 })
  doc = circle(circle(doc, .31), .31 * Math.cos(PI / 6))
  for (let i = 0; i < 6; i++) {
    const a = PI / 2 + i * PI / 3
    const cx = .66 * Math.cos(a), cy = .66 * Math.sin(a)
    for (const r of [.325, .325 * 2 / (1 + Math.sqrt(5)), .1625])
      doc = put(doc, 'sub', { did: Number(child.slice(1)), cx, cy, r, rot: i * PI / 3 })
  }
  return leads(doc, rays)
}

function inscription(word: string, slots: number): string {
  return slots < 3 ? '' : word[0] + word[1].repeat(Math.min(72, slots) - 2) + word[2]
}

function amplifier(circles: number, rays: number, text: string): SigilDoc {
  let doc = emptyDoc()
  for (let i = 0; i < circles; i++) doc = circle(doc, .1 + .88 * i / Math.max(1, circles - 1))
  doc = leads(doc, rays)
  doc.ins = { text, layout: 'ring' }
  return doc
}

export interface GraduationProduction {
  generators: Record<ProductionElement, string>
  amplifier: string
}

/** Carry completed usable production from a temporary installer through native body/context checks. */
export function reuseProductionCaches(g: Game, prepared: Game): void {
  const rows = prepared.productionCacheEntries().filter(row => g.designReady(row.id))
  const ids = new Set(rows.map(row => row.id))
  for (const row of prepared.geometryCacheEntries()) if (ids.has(row.id)) g.rememberGeometryCache(row)
  for (const row of rows) g.rememberProductionCache(row)
}

/** A complete, ordinary blueprint: sources merge before one shared amplifier chain. */
function productionPlan(sources: string[], amp: string, count: number, currency = ''): SupplyPlan {
  const blueprint: Blueprint = { nodes: [], links: [] }
  const node = (id: string, type: string, x: number, y: number, design?: string, cfg?: Record<string, number>) => {
    blueprint.nodes.push({ id: `gp-${id}`, type, x, y, ...(design ? { design } : {}), ...(cfg ? { cfg } : {}) })
    return `gp-${id}`
  }
  const wire = (from: string, to: string, fromPort = 'out') => blueprint.links.push({ id: `gp-link-${blueprint.links.length + 1}`, from, fromPort, to, toPort: 'in' })
  const merge = node('merge', 'merger', 400, 220)
  for (const [i, design] of sources.entries()) {
    const id = node(`source-${i + 1}`, 'sigil', 40 + (i % 2) * 180, 80 + Math.floor(i / 2) * 150, design, { combined: 1 })
    wire(id, merge)
  }
  let last = merge
  for (let i = 0; i < count; i++) {
    const id = node(`amp-${i + 1}`, 'sigil', 600 + (i % 4) * 190, 80 + Math.floor(i / 4) * 150, amp)
    wire(last, id); last = id
  }
  if (currency === 'mana' || currency === 'insight') wire(last, node('sink', currency === 'mana' ? 'condenser' : 'altar', 1390, 220))
  else if (FUSED_ELEMENTS.includes(currency as typeof FUSED_ELEMENTS[number]))
    wire(last, node('fusion', 'fusion', 1390, 220, undefined, { recipe: FUSED_ELEMENTS.indexOf(currency as typeof FUSED_ELEMENTS[number]) }))
  else if (!currency) {
    const split = node('split', 'splitter', 1390, 220, undefined, { n: 6, w1: 6, w2: 1, w3: 1, w4: 1, w5: 1, w6: 1 })
    wire(last, split)
    wire(split, node('mana', 'condenser', 1590, 60), 'o1')
    wire(split, node('insight', 'altar', 1590, 210), 'o2')
    for (let i = 0; i < FUSED_ELEMENTS.length; i++)
      wire(split, node(`fusion-${i}`, 'fusion', 1590, 360 + i * 150, undefined, { recipe: i }), `o${i + 3}`)
  }
  const sigils = blueprint.nodes.filter(n => n.type === 'sigil')
  return { name: `毕业·${CURRENCY_NAMES[currency] || '全资源'}供给`, blueprint, ley: {
    pos: Object.fromEntries(sigils.map((n, i) => [n.id, { x: -.92 + 1.84 * i / Math.max(1, sigils.length - 1), y: 0 }])),
    lines: [{ id: 'gp-line', a: { x: -.98, y: 0 }, b: { x: .98, y: 0 } }],
  } }
}

function fillSupplyPlans(g: Game, gifts: GraduationProduction): void {
  const slots = Math.min(20, g.slotsMax()), limit = Math.min(16, slots - 1, Math.floor(g.stats.get('amp.chain')))
  // Reuse one solver and its geometry cache across the bounded allocation search.
  const probe = new Game(deserialize(serialize(g.state)))
  const environments = new Map<string, ReturnType<Game['nodeEnv']>>()
  const measure = (plan: SupplyPlan) => {
    const count = plan.blueprint.nodes.filter(n => n.id.startsWith('gp-source-')).length
    const key = (n: Blueprint['nodes'][number]) => `${count}:${n.id}:${n.type}:${n.design ?? ''}`
    // Geometry and positions depend on the number of source cells, not their element.
    // Obtain every environment from Game; the graph still uses the live node solvers.
    if (plan.blueprint.nodes.some(n => !environments.has(key(n)))) {
      probe.setBlueprint(plan.blueprint); probe.setLey(plan.ley)
      for (const n of plan.blueprint.nodes) if (!environments.has(key(n))) environments.set(key(n), probe.nodeEnv(n))
    }
    const flow = solveBlueprint(plan.blueprint, { type: id => R.nodes.get(id), env: n => environments.get(key(n))!, active: () => true })
    const rates: Record<string, Decimal> = {}
    for (const [currency, value] of Object.entries(flow.produce)) {
      const id = currency === 'insight.aether' ? 'insight' : currency
      rates[id] = (rates[id] ?? new Decimal(0)).add(probe.produceUnit(currency).mul(value))
    }
    return rates
  }
  const rates = Object.fromEntries(Object.entries(gifts.generators).map(([element, id]) =>
    [element, measure(productionPlan(Array(slots).fill(id), gifts.amplifier, 0, element))]))
  const currencies = ['mana', 'insight', ...Object.keys(ELEMENT_NAMES), ...FUSED_ELEMENTS]
  for (const currency of currencies) {
    const old = g.state.supplyPlans[currency]
    // A player's saved plan takes priority. Rebuild only a broken plan made by this installer.
    if (old && (g.supplyPlanValid(old) || !old.blueprint.nodes.every(n => n.id.startsWith('gp-')))) continue
    let best: SupplyPlan | undefined, income = new Decimal(0)
    for (let amps = 0; amps <= limit; amps++) {
      const n = slots - amps
      const pair = FUSIONS[currency as keyof typeof FUSIONS]
      let candidates: string[][]
      if (pair) {
        const [a, b] = pair, ra = rates[a], rb = rates[b]
        // Match the two actual input rates, then inspect the adjacent integer allocations.
        const slope = ra[a].sub(ra[b] ?? 0).sub(rb[a] ?? 0).add(rb[b])
        const allocation = slope.eq(0) ? n / 2 : rb[b].sub(rb[a] ?? 0).mul(n).div(slope).toNumber()
        const mid = Math.max(0, Math.min(n, Math.round(allocation)))
        candidates = [...new Set([Math.max(0, mid - 1), mid, Math.min(n, mid + 1)])]
          .map(k => [...Array(k).fill(gifts.generators[a]), ...Array(n - k).fill(gifts.generators[b])])
      } else candidates = [Array(n).fill(gifts.generators[(currency === 'mana' || currency === 'insight' ? 'fire' : currency) as ProductionElement])]
      for (const sources of candidates) {
        const plan = productionPlan(sources, gifts.amplifier, amps, currency)
        const rate = measure(plan)[currency] ?? new Decimal(0)
        if (rate.gt(income)) { best = plan; income = rate }
      }
    }
    if (!best || !income.isFinite() || !g.saveSupplyPlan(currency, best.name, best.blueprint, best.ley))
      throw new Error(`Invalid graduation supply plan: ${currency}`)
    probe.setBlueprint(best.blueprint); probe.setLey(best.ley)
    const actual = probe.rate(currency)
    if (!actual.isFinite() || !actual.gt(0) || actual.div(income).sub(1).abs().gt(1e-8))
      throw new Error(`Graduation supply forecast mismatch: ${currency}`)
  }
  // The validated plans already solved these exact documents and contexts.
  // Carry their bounded caches back with the same body checks as Worker handoff.
  reuseProductionCaches(g, probe)
}

/** Cheats still supply ordinary editable documents evaluated by the live rules. */
export function fillGraduationProduction(g: Game): GraduationProduction {
  const emptyBlueprint = g.state.blueprint.nodes.length === 1 && g.state.blueprint.nodes[0].type === 'condenser' && !g.state.blueprint.links.length
  const folder = (key: string, name: string): string => {
    const flag = `testing.production.folder.${key}`, old = 'f' + g.state.flags[flag]
    if (g.state.designFolders.some(f => f.id === old)) return old
    const id = g.createDesignFolder(name)
    g.state.flags[flag] = Number(id.slice(1))
    return id
  }
  const main = folder('main', '毕业生产阵'), children = folder('children', '毕业基础子阵')
  const design = (key: string, name: string, doc: SigilDoc): string => {
    const flag = `testing.production.${key}`, old = 'd' + g.state.flags[flag]
    if (g.state.designs[old]) {
      const d = g.state.designs[old]
      d.doc = doc; d.name = name; d.rev++; d.updated = Date.now()
      delete d.unresolved
      g.invalidate()
      return old
    }
    const id = g.createDesign(name, doc)
    g.state.flags[flag] = Number(id.slice(1))
    return id
  }
  const generators = {} as GraduationProduction['generators']
  const depth = Math.min(10, g.economicSubDepth())
  for (const element of Object.keys(ELEMENT_NAMES) as ProductionElement[]) {
    let child = design(`${element}.0`, `${ELEMENT_NAMES[element]}·基础子阵`, leaf(element))
    g.moveDesign(child, children)
    for (let i = 1; i <= depth; i++) {
      // Six rays anchor the chamber centers. More global ray rewards are paid
      // only at the outer layer after the inscription coupling research.
      const doc = chamber(child, i === depth ? 96 : 6)
      if (i === depth) doc.ins = { text: inscription(WORDS[element], g.ctx().ins?.slots ?? 0), layout: 'ring' }
      child = design(`${element}.${i}`, i === depth ? `毕业·${ELEMENT_NAMES[element]}生成阵` : `${ELEMENT_NAMES[element]}·${i}级子阵`, doc)
      g.moveDesign(child, i === depth ? main : children)
    }
    generators[element] = child
  }
  const text = inscription('TVW', g.ctx().ins?.slots ?? 0)
  const amp = design('amplifier', '毕业·同心增幅阵', amplifier(149, 30, text))
  g.moveDesign(amp, main)
  const gifts = { generators, amplifier: amp }
  fillSupplyPlans(g, gifts)
  if (emptyBlueprint) {
    const slots = Math.min(20, g.slotsMax()), sources = Object.values(generators).flatMap(id => [id, id])
    const amps = Math.min(16, slots - sources.length)
    const plan = productionPlan(sources, amp, amps)
    if (!g.supplyPlanValid(plan)) throw new Error('Invalid graduation starting blueprint')
    g.applySupplyPlan(plan)
  }
  return gifts
}
