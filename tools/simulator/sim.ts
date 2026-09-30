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
const PHI = (1 + Math.sqrt(5)) / 2

type Builder = { id: string; needs: string[]; build: () => SigilDoc; delay?: number; tier?: number }

const tri = (d: SigilDoc, R_ = 1, rot = P / 2) => addShape(d, 'tri', { cx: 0, cy: 0, R: R_, rot })
const circ = (d: SigilDoc, r: number) => addShape(d, 'circle', { cx: 0, cy: 0, r }).doc
function ringDoc(n: number, rr: number, R_: number, hexa: boolean): SigilDoc {
  let d = emptyDoc()
  for (let i = 0; i < n; i++) {
    const a = P / 2 + (i * 2 * P) / n, cx = rr * Math.cos(a), cy = rr * Math.sin(a)
    d = polyAt(d, 'tri', cx, cy, R_, a); if (hexa) d = polyAt(d, 'tri', cx, cy, R_, a + P / 3)
    d = circAt(d, cx, cy, R_)
  }
  return d
}
const circAt = (d: SigilDoc, cx: number, cy: number, r: number) => addShape(d, 'circle', { cx, cy, r }).doc
const polyAt = (d: SigilDoc, prim: string, cx: number, cy: number, R_: number, rot: number) => addShape(d, prim, { cx, cy, R: R_, rot }).doc

export const BUILDERS: Builder[] = [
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
  // ── Ward tier II designs ──
  {
    // Six chambered triangles around the ward (chamber + circumscribe + 6-fold rotation).
    id: 'C6', tier: 2, delay: 600, needs: [], build: () => {
      let d = emptyDoc()
      for (let i = 0; i < 6; i++) {
        const a = P / 2 + (i * P) / 3
        const cx = 0.6 * Math.cos(a), cy = 0.6 * Math.sin(a)
        d = polyAt(d, 'tri', cx, cy, 0.26, a)
        d = circAt(d, cx, cy, 0.26)
      }
      return d
    },
  },
  {
    // Twelve chambered triangles (needs a 12-fold symmetry cap to shine).
    id: 'C12', tier: 2, delay: 2400, needs: [], build: () => ringDoc(12, 0.75, 0.17, false),
  },
  {
    // Twelve chambered hexagrams: interstices everywhere, chambers traded away.
    id: 'C12H', tier: 2, delay: 5400, needs: [], build: () => ringDoc(12, 0.75, 0.17, true),
  },
  {
    // Hexagram with its incircle and interstices, each tip chambered.
    id: 'H6', tier: 2, delay: 1200, needs: ['r.hex'], build: () => {
      const t = tri(emptyDoc(), 0.9); let d = tri(t.doc, 0.9, P / 2 + P / 3).doc
      d = applyConstruct(d, t.id, 'incircle').doc
      d = circ(d, 0.9)
      return d
    },
  },
  {
    // Confluence: a vesica with a triangle on one side and a square on the other.
    id: 'X2', tier: 2, delay: 1800, needs: ['r.square'], build: () => {
      let d = circAt(emptyDoc(), -0.3, 0, 0.6)
      d = circAt(d, 0.3, 0, 0.6)
      d = polyAt(d, 'tri', -0.55, 0, 0.25, P); d = circAt(d, -0.55, 0, 0.25)
      d = polyAt(d, 'square', 0.55, 0, 0.25, P / 4); d = circAt(d, 0.55, 0, 0.25)
      return d
    },
  },
  // ── Ward tier III designs ──
  {
    // Harmonic hexagrams: two concentric hexagrams at the golden ratio, each chambered.
    id: 'HG', tier: 3, delay: 1800, needs: ['r.hex'], build: () => {
      let d = emptyDoc()
      for (const R_ of [0.9, 0.9 / PHI]) {
        const t = tri(d, R_); d = tri(t.doc, R_, P / 2 + P / 3).doc
        d = circ(d, R_)
      }
      return d
    },
  },
]

/** Golden pentagram for the aether slot: pentagon, {5/2} star, inner pentagon, circumcircle. */
export const AETHER_DOC = () => {
  let d = polyAt(emptyDoc(), 'pent', 0, 0, 0.9, P / 2)
  d = addShape(d, 'star', { cx: 0, cy: 0, R: 0.9, rot: P / 2, n: 5, k: 2 }).doc
  d = polyAt(d, 'pent', 0, 0, 0.9 * Math.cos((2 * P) / 5) / Math.cos(P / 5), P / 2 + P / 5)
  return circ(d, 0.9)
}
/** A centred sub-sigil of design `did` framed by a ring of n chambered triangles (frame order n). */
export function nestDoc(did: number, n: number, r = 0.55): SigilDoc {
  let d = addShape(emptyDoc(), 'sub', { did, cx: 0, cy: 0, r, rot: 0 }).doc
  const rr = (1 + r) / 2 + 0.02, R_ = Math.min(0.2, rr * Math.sin(P / n) * 0.9)
  for (let i = 0; i < n; i++) {
    const a = P / 2 + (i * 2 * P) / n
    d = polyAt(d, 'tri', rr * Math.cos(a), rr * Math.sin(a), R_, a)
    d = circAt(d, rr * Math.cos(a), rr * Math.sin(a), R_)
  }
  return d
}

/** Reference trial entries a competent player would submit. */
const TRIAL_DOCS: Record<string, () => SigilDoc> = {
  't.light': () => tri(emptyDoc(), 1).doc,
  't.single': () => { const t = tri(emptyDoc()); return applyConstruct(t.doc, t.id, 'incircle').doc },
  't.ten': () => { const t = tri(emptyDoc()); let d = tri(t.doc, 1, P / 2 + P / 3).doc; d = applyConstruct(d, t.id, 'incircle').doc; return circ(d, 0.5) },
  't.lines': () => { let d = emptyDoc(); for (let i = 0; i < 6; i++) d = addShape(d, 'segment', { x1: 0, y1: 0, x2: Math.cos(P / 2 + (i * P) / 3), y2: Math.sin(P / 2 + (i * P) / 3) }).doc; return d },
  't.pentad': () => AETHER_DOC(),
  't.pair': () => { const t = tri(emptyDoc(), 0.9); return circ(tri(t.doc, 0.45, -P / 2).doc, 0.9) },
  't.circles': () => { let d = emptyDoc(); for (let i = 0; i < 6; i++) d = circAt(d, 0.5 * Math.cos((i * P) / 3), 0.5 * Math.sin((i * P) / 3), 0.5); return circ(d, 0.5) },
}

export interface SimEvent { t: number; what: string }

export function runSim(opts: { maxHours?: number; dt?: number; stopAtAllStars?: boolean; naive?: boolean } = {}) {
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
  g.bus.on('ward:advance', ({ tier }) => log(`ward ${tier}`))
  g.bus.on('ascend', ({ gain }) => log(`ascend +${gain.toString()}`))
  g.bus.on('trial:record', ({ id, score }) => log(`trial ${id} ${score.toPrecision(3)}`))

  const RESEARCH_ORDER = ['r.square', 'r.splitter', 'r.hex', 'r.segment', 'r.amplifier', 'r.ray', 'r.star', 'r.symcap', 'r.fusion', 'r.junction2', 'r.symcap2', 'r.pent', 'r.sub', 'r.symcap3']
  const trialAt = new Map<string, number>()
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

  // Chapter III: frozen child designs for nesting (a player keeps a library of proven designs).
  const nest = { child: '', child2: '' }
  const dynamic: Builder[] = []
  const nestSetup = () => {
    if (opts.naive || g.state.ward < 3 || !g.hasResearch('r.sub')) return
    if (!nest.child) {
      nest.child = g.createDesign('child', docs.get('C12')!)
      const did = Number(nest.child.slice(1))
      for (const r of [0.45, 0.55, 0.65]) {
        const id = `N12-${r}`
        docs.set(id, nestDoc(did, 12, r))
        dynamic.push({ id, tier: 3, delay: 1200, needs: ['r.sub'], build: () => docs.get(id)! })
      }
      log('nest child saved')
    }
    if (!nest.child2 && g.stats.get('sub.depth') >= 2) {
      nest.child2 = g.createDesign('child2', nestDoc(Number(nest.child.slice(1)), 12, 0.55))
      const id = 'N12x2'
      docs.set(id, nestDoc(Number(nest.child2.slice(1)), 12, 0.55))
      dynamic.push({ id, tier: 3, delay: 1800, needs: ['r.sub'], build: () => docs.get(id)! })
      log('nest child2 saved')
    }
  }

  const decide = () => {
    nestSetup()
    // Pick the design maximising condensed mana.
    let best = { id: '', v: -1 }
    const pool = opts.naive ? BUILDERS.filter(b => b.id === 'F1' || b.id === 'E1' || b.id === 'W1' || b.id === 'A1') : [...BUILDERS, ...dynamic]
    for (const b of pool) {
      if (!b.needs.every(n => g.hasResearch(n)) || (b.tier ?? 1) > g.state.ward) continue
      if (!availSince.has(b.id)) availSince.set(b.id, g.state.life.playTime)
      if (g.state.life.playTime - availSince.get(b.id)! < (b.delay ?? 0)) continue
      const doc = docs.get(b.id)!
      const { a, r } = rateOf(doc)
      g.notice(a)
      let v = 0
      for (const [e, x] of Object.entries(r)) v += x * (R.resources.get(e)?.condense ?? 1)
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
    const aetherSlot = !opts.naive && g.state.ward >= 3 && g.hasResearch('r.pent') && slots >= 3 ? slots - 1 : -1
    if (aetherSlot >= 0 && !g.state.designs['el-aether']) {
      g.state.designs['el-aether'] = { id: 'el-aether', name: 'el-aether', doc: AETHER_DOC(), rev: 1, history: [], created: 0, updated: 0 }
      g.state.designOrder.push('el-aether')
    }
    for (let i = 0; i < slots; i++) {
      let did = i === aetherSlot ? 'el-aether' : designId
      const el = needEl[i]
      if (i !== aetherSlot && el && elDocs[el] && BUILDERS.find(b => b.id === elDocs[el])!.needs.every(n => g.hasResearch(n))) {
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
        if (did === 'el-aether') { bp.links.push({ id: `l${nid}${p.id}`, from: nid, fromPort: p.id, to: cond.id, toPort: 'in' }); continue }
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
    const saving = false
    while (bought && guard++ < 50) {
      bought = false
      const ups = R.upgrades.all().filter(u => u.visible(g.state) && !g.upgradeMaxed(u.id))
        .map(u => ({ u, c: g.upgradeCost(u.id) }))
        .filter(x => g.state.res[x.u.currency].gte(x.c) && !(saving && x.u.currency === 'mana'))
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
      const rate = g.reforgeRate()
      const peak = (g.state.flags['sim.peak'] ?? 0)
      if (rate > peak) g.state.flags['sim.peak'] = rate
      // Past the peak, or after 30 minutes (stardust bought now compounds through the star chart).
      const ch2 = g.state.ward >= 2 && g.state.run.time > 180 && (rate < peak * 0.95 || g.state.run.time > 30 * 60)
      if (ch2 || (g.state.ward < 2 && (g.state.life.reforges === 0 || gain.gte(total.mul(0.6).max(3)) || g.state.run.time > 40 * 60))) {
        g.state.flags['sim.peak'] = 0
        if (!firstReforge.t) firstReforge.t = g.state.life.playTime
        log(`reforge +${gain.toString()} (run ${(g.state.run.time / 60).toFixed(1)} min)`)
        g.reforge()
        current = ''
      }
    }
    // Ward tier: advance as soon as the gate is met.
    if (g.canAdvanceWard()) g.advanceWard()
    // Trials: resubmit reference entries every 20 minutes (records improve with stats).
    if (g.state.ward >= 2) for (const t of R.trials.all()) {
      if (g.state.life.playTime - (trialAt.get(t.id) ?? -1e9) < 1200) continue
      trialAt.set(t.id, g.state.life.playTime)
      const mk = TRIAL_DOCS[t.id]
      if (mk) g.submitTrial(t.id, mk())
    }
    // Ascension: when the gain is at least half of everything earned so far (min 3).
    if (g.canAscend()) {
      const gain = g.ascendGain()
      if (gain.gte(g.state.life.crownTotal.mul(0.5).max(3))) { g.ascend(); current = '' }
    }
    // Stars cheapest first (each chart pays with its own currency).
    const stars = R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => a.cost - b.cost)
    for (const s of stars) g.lightStar(s.id)
  }

  let acc = 0
  const milestones: Record<string, number> = {}
  const samples: string[] = []
  let nextSample = 0
  while (g.state.life.playTime < maxT) {
    acc += dt
    if (acc >= 5) { acc = 0; decide() }
    g.tick(dt)
    if (g.state.life.playTime >= nextSample) {
      nextSample += 1800
      const u = g.state.upgrades
      samples.push(`${(g.state.life.playTime / 3600).toFixed(1)}h w${g.state.ward} runM=${g.state.run.manaTotal.max(1).log10().toFixed(1)} dust=${g.state.res.stardust.max(1).log10().toFixed(1)} dustTot=${g.state.life.stardustTotal.max(1).log10().toFixed(1)} forge=${u['f.fire'] ?? 0}/${u['f.cap'] ?? 0}/${u['f.k'] ?? 0} k=${g.stats.get('k').toFixed(2)} P=${g.bestDesignP().toFixed(1)} stars=${g.state.stars.length} crown=${g.state.life.crownTotal.toString()} reforges=${g.state.life.reforges} aether=${g.state.res.aether.max(1).log10().toFixed(1)} design=${current}`)
    }
    for (const [k, th] of [['mana 1e3', 1e3], ['mana 1e4', 1e4], ['mana 1e5', 1e5], ['mana 1e6', 1e6]] as const) {
      if (!milestones[k] && g.state.run.manaTotal.gte(th) && g.state.life.reforges === 0) { milestones[k] = g.state.life.playTime; log(k) }
    }
    if (opts.stopAtAllStars !== false && g.state.stars.length === R.stars.all().filter(s => (s.sky ?? 'I') === 'I').length && g.state.ward < 2 && !R.wardTiers.all().length) { log('all stars'); break }
  }
  return { samples, events, firstReforge: firstReforge.t, game: g, stardust: g.state.life.stardustTotal as Decimal }
}
