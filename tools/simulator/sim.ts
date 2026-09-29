/**
 * Headless pacing simulator. Plays the real Game with a scripted "competent player" policy:
 * builds reference designs as research allows, fills node slots, routes flows to the condenser
 * and altar, buys research/upgrades greedily, reforges and lights stars.
 */
import Decimal from 'break_eternity.js'
import '../../src/content'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { addShape, applyConstruct } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { generatorRates } from '../../src/content/economy/nodes'

const P = Math.PI

type Builder = { id: string; needs: string[]; build: () => SigilDoc; delay?: number }

const tri = (d: SigilDoc, R_ = 1, rot = P / 2) => addShape(d, 'tri', { cx: 0, cy: 0, R: R_, rot })
const circ = (d: SigilDoc, r: number) => addShape(d, 'circle', { cx: 0, cy: 0, r }).doc

const BUILDERS: Builder[] = [
  { id: 'F1', delay: 0, needs: [], build: () => tri(emptyDoc()).doc },
  { id: 'F2', delay: 150, needs: [], build: () => { const t = tri(emptyDoc()); return applyConstruct(t.doc, t.id, 'incircle').doc } },
  { id: 'F3', delay: 480, needs: [], build: () => { const t = tri(emptyDoc()); let d = tri(t.doc, 1, P / 2 + P / 3).doc; return applyConstruct(d, t.id, 'incircle').doc } },
  {
    // Concentric rings: the echo rule is found by experimenting (delay models the search).
    id: 'F4', delay: 900, needs: [], build: () => {
      const t = tri(emptyDoc(), 0.8); let d = tri(t.doc, 0.8, P / 2 + P / 3).doc
      d = applyConstruct(d, t.id, 'incircle').doc; d = circ(d, 0.8); d = circ(d, 0.87); d = circ(d, 0.94); return d
    },
  },
  { id: 'E1', delay: 60, needs: ['r.square'], build: () => { const s = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: 1, rot: P / 4 }); return applyConstruct(s.doc, s.id, 'incircle').doc } },
  {
    id: 'M1', needs: ['r.square'], build: () => {
      const t = tri(emptyDoc()); let d = tri(t.doc, 1, P / 2 + P / 3).doc; d = applyConstruct(d, t.id, 'incircle').doc
      const s = addShape(d, 'square', { cx: 0, cy: 0, R: 0.5, rot: P / 4 }); return applyConstruct(s.doc, s.id, 'incircle').doc
    },
  },
  { id: 'W1', delay: 60, needs: ['r.hex'], build: () => { const s = addShape(emptyDoc(), 'hex', { cx: 0, cy: 0, R: 1, rot: P / 2 }); return applyConstruct(s.doc, s.id, 'incircle').doc } },
  {
    id: 'A1', needs: ['r.segment'], build: () => {
      let d = emptyDoc()
      for (let i = 0; i < 6; i++) d = addShape(d, 'segment', { x1: 0, y1: 0, x2: Math.cos(P / 2 + (i * P) / 3), y2: Math.sin(P / 2 + (i * P) / 3) }).doc
      return d
    },
  },
  {
    id: 'F5', delay: 300, needs: ['r.star'], build: () => {
      const t = tri(emptyDoc(), 0.3); let d = tri(t.doc, 0.3, P / 2 + P / 3).doc
      d = applyConstruct(d, t.id, 'incircle').doc; d = circ(d, 0.3)
      d = addShape(d, 'star', { cx: 0, cy: 0, R: 0.95, rot: P / 2, n: 8, k: 3 }).doc
      d = circ(d, 0.6); d = circ(d, 0.75); return d
    },
  },
]

export interface SimEvent { t: number; what: string }

export function runSim(opts: { maxHours?: number; dt?: number } = {}) {
  const g = new Game()
  const dt = opts.dt ?? 1
  const maxT = (opts.maxHours ?? 4) * 3600
  const events: SimEvent[] = []
  const log = (what: string) => events.push({ t: g.state.life.playTime, what })
  const docs = new Map<string, SigilDoc>()
  const availSince = new Map<string, number>()
  for (const b of BUILDERS) docs.set(b.id, b.build())
  g.bus.on('research:done', ({ id }) => log(`research ${id}`))
  g.bus.on('star:lit', ({ id }) => log(`star ${id}`))
  g.bus.on('named:found', ({ id }) => log(`named ${id}`))
  g.bus.on('rule:mastered', ({ rule, via }) => via === 'explore' && log(`rule ${rule}`))

  const RESEARCH_ORDER = ['r.square', 'r.splitter', 'r.hex', 'r.segment', 'r.amplifier', 'r.ray', 'r.star', 'r.symcap']
  const DRAFTING = R.research.all().filter(r => r.branch === 'drafting').map(r => r.id)
  const DEEPEN = R.research.all().filter(r => r.branch === 'deepen').map(r => r.id)
  let designId = ''
  let current = ''
  const firstReforge = { t: 0 }

  const rateOf = (doc: SigilDoc) => {
    const a = g.analyzeDoc(doc)
    const r = generatorRates({ stats: g.stats, analysis: a, k: g.stats.get('k') })
    return { a, r }
  }

  const decide = () => {
    // Pick the design maximising condensed mana.
    let best = { id: '', v: -1 }
    for (const b of BUILDERS) {
      if (!b.needs.every(n => g.hasResearch(n))) continue
      if (!availSince.has(b.id)) availSince.set(b.id, g.state.life.playTime)
      if (g.state.life.playTime - availSince.get(b.id)! < (b.delay ?? 0)) continue
      const doc = docs.get(b.id)!
      const { a, r } = rateOf(doc)
      g.notice(a)
      const v = r.fire * 1 + r.earth * 1.5 + r.water * 2 + r.wind * 2.5
      if (v > best.v) best = { id: b.id, v }
    }
    if (best.id && best.id !== current) {
      if (!designId) designId = g.createDesign('sim', docs.get(best.id)!)
      else g.saveDesign(designId, docs.get(best.id)!)
      current = best.id
    }
    // Wanted currencies for the next research.
    const nextR = RESEARCH_ORDER.map(id => R.research.get(id)!).find(r => g.researchReady(r.id))
    const needEl = nextR ? Object.keys(nextR.cost).filter(k => k !== 'insight' && g.state.res[k].lt(nextR.cost[k])) : []
    const nextInsight = nextR ? nextR.cost.insight ?? 0 : 0
    // Rebuild the blueprint
    const bp = g.state.blueprint
    bp.links = []
    const cond = bp.nodes.find(n => n.type === 'condenser')!
    const altar = bp.nodes.find(n => n.type === 'altar')
    bp.nodes = bp.nodes.filter(n => n.type !== 'sigil' && n.type !== 'splitter')
    const slots = g.slotsMax()
    const elDocs: Record<string, string> = { earth: 'E1', water: 'W1', wind: 'A1', fire: 'F3' }
    for (let i = 0; i < slots; i++) {
      let did = designId
      const el = needEl[i]
      if (el && elDocs[el] && BUILDERS.find(b => b.id === elDocs[el])!.needs.every(n => g.hasResearch(n))) {
        const key = `el-${el}`
        if (!g.state.designs[key]) {
          g.state.designs[key] = { id: key, name: key, doc: docs.get(elDocs[el])!, rev: 1, history: [], created: 0, updated: 0 }
          g.state.designOrder.push(key)
        }
        did = key
      }
      const nid = `sn${i}`
      bp.nodes.push({ id: nid, type: 'sigil', x: cond.x - 380, y: cond.y - 60 + (i - (slots - 1) / 2) * 175, design: did })
      const env = g.nodeEnv(bp.nodes[bp.nodes.length - 1])
      const ports = R.nodes.must('sigil').ports(bp.nodes[bp.nodes.length - 1], env)
      // After the main line, one slot keeps feeding the altar while deepening or drafting remains.
      const tail = !nextR && slots > 1 && [...DEEPEN, ...DRAFTING].some(id => g.researchReady(id))
      const toAltar = altar && (nextR ? (slots === 1 ? g.state.res.insight.lt(nextR.cost.insight ?? 0) && g.state.life.playTime % 60 < 30 : i === slots - 1) : tail && i === slots - 1)
      for (const p of ports) {
        if (did !== designId) continue // element nodes store their output
        bp.links.push({ id: `l${nid}${p.id}`, from: nid, fromPort: p.id, to: toAltar ? altar!.id : cond.id, toPort: 'in' })
      }
    }
    g.setBlueprint(bp)
    // Purchases
    for (const id of RESEARCH_ORDER) if (g.researchReady(id)) g.research(id)
    // Deepening: cheapest level first while it stays small next to the next main research.
    for (let n = 0; n < 12; n++) {
      const opts = DEEPEN.filter(id => g.researchReady(id)).map(id => ({ id, c: g.researchCost(id) }))
        .filter(x => g.canAfford(x.c)).sort((a, b) => a.c.insight.cmp(b.c.insight))
      const pick = opts[0]
      if (!pick) break
      if (nextR && pick.c.insight.gt(Math.max(nextInsight * 0.25, 1)) && g.state.res.insight.sub(pick.c.insight).lt(nextInsight)) break
      g.research(pick.id)
    }
    // Drafting aids are conveniences: bought once insight is comfortably spare.
    for (const id of DRAFTING) if (g.researchReady(id) && g.state.res.insight.gte(R.research.must(id).cost.insight * (nextR ? 3 : 1))) g.research(id)
    let bought = true
    let guard = 0
    while (bought && guard++ < 50) {
      bought = false
      const ups = R.upgrades.all().filter(u => u.visible(g.state) && !g.upgradeMaxed(u.id))
        .map(u => ({ u, c: g.upgradeCost(u.id) }))
        .filter(x => g.state.res[x.u.currency].gte(x.c))
        .sort((a, b) => a.c.cmp(b.c))
      for (const x of ups) {
        if (x.u.id === 'u.capacity') {
          const load = g.analysisFor(designId)?.load ?? 0
          if (load <= g.stats.get('capacity') && x.c.gt(g.state.res.mana.mul(0.3))) continue
        }
        if (g.buyUpgrade(x.u.id)) { bought = true; break }
      }
    }
    // Reforge policy
    if (g.canReforge()) {
      const gain = g.reforgeGain()
      const total = g.state.life.stardustTotal
      if (g.state.life.reforges === 0 || gain.gte(total.mul(0.6).max(3)) || g.state.run.time > 40 * 60) {
        if (!firstReforge.t) firstReforge.t = g.state.life.playTime
        log(`reforge +${gain.toString()} (run ${(g.state.run.time / 60).toFixed(1)} min)`)
        g.reforge()
        current = ''
      }
    }
    // Stars cheapest first
    const stars = R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => a.cost - b.cost)
    for (const s of stars) g.lightStar(s.id)
  }

  let acc = 0
  const milestones: Record<string, number> = {}
  while (g.state.life.playTime < maxT) {
    acc += dt
    if (acc >= 5) { acc = 0; decide() }
    g.tick(dt)
    for (const [k, th] of [['mana 1e3', 1e3], ['mana 1e4', 1e4], ['mana 1e5', 1e5], ['mana 1e6', 1e6]] as const) {
      if (!milestones[k] && g.state.run.manaTotal.gte(th) && g.state.life.reforges === 0) { milestones[k] = g.state.life.playTime; log(k) }
    }
    if (g.state.stars.length === R.stars.all().length) { log('all stars'); break }
  }
  return { events, firstReforge: firstReforge.t, game: g, stardust: g.state.life.stardustTotal as Decimal }
}
