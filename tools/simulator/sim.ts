/**
 * Headless pacing simulator. Plays the real Game with a scripted "competent player" policy:
 * builds reference designs as research allows, fills node slots, routes flows to the condenser
 * and altar, buys research/upgrades greedily, reforges and lights stars.
 */
import { bestLayout } from './ley_layouts'
import { yantraDoc } from './yantra'
import { albumCheck, albumOpen, albumSlotsOpen, enshrine, unenshrine } from '../../src/content/economy/chapter6'
import { BAL as BAL_ALB } from '../../src/content/economy/balance'
const C6ALB = BAL_ALB.ch6.album
import Decimal from 'break_eternity.js'
import '../../src/content'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'
import { addShape, applyConstruct } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { generatorRates } from '../../src/content/economy/nodes'
import { deserialize } from '../../src/core/save/save'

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

/** Reuleaux arcs around a regular odd polygon of circumradius R_ (centred, first vertex at rot). */
export function reuleauxArcs(d: SigilDoc, n: number, R_: number, rot: number): SigilDoc {
  const vs = Array.from({ length: n }, (_, i) => ({ x: R_ * Math.cos(rot + (i * 2 * P) / n), y: R_ * Math.sin(rot + (i * 2 * P) / n) }))
  for (let i = 0; i < n; i++) {
    const v = vs[i], p = vs[(i + (n - 1) / 2) % n], q = vs[(i + (n + 1) / 2) % n]
    const r = Math.hypot(p.x - v.x, p.y - v.y), c = Math.hypot(q.x - p.x, q.y - p.y)
    const sag = r - Math.sqrt(r * r - (c / 2) ** 2)
    const u = { x: q.x - p.x, y: q.y - p.y }, nn = { x: -u.y, y: u.x }, m = { x: (p.x + q.x) / 2 - v.x, y: (p.y + q.y) / 2 - v.y }
    d = addShape(d, 'arc', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, h: nn.x * m.x + nn.y * m.y > 0 ? sag : -sag }).doc
  }
  return d
}
/** Golden pentagram with Reuleaux arcs: constant width on the aether core. */
export const AETHER_DOC4 = () => reuleauxArcs(AETHER_DOC(), 5, 0.9, P / 2)
/** A nested child at the centre, n chambered triangles in the petals of an n-petal rose, optional deltoid locks. */
export function roseNestDoc(did: number, n: number, lock: boolean, r = 0.42): SigilDoc {
  let d = did >= 0 ? addShape(emptyDoc(), 'sub', { did, cx: 0, cy: 0, r, rot: 0 }).doc : emptyDoc()
  d = addShape(d, 'rose', { cx: 0, cy: 0, R: 0.98, rot: P / 2, n }).doc
  const rr = 0.74, R_ = 0.14 * (6 / n)
  for (let i = 0; i < n; i++) {
    const a = P / 2 + (i * 2 * P) / n
    d = polyAt(d, 'tri', rr * Math.cos(a), rr * Math.sin(a), R_, a)
    d = circAt(d, rr * Math.cos(a), rr * Math.sin(a), R_)
  }
  if (lock) d = addShape(d, 'cycloid', { cx: 0, cy: 0, R: rr + R_, rot: P / 2, n }).doc
  return d
}
/** Five shrinking triangles on a golden spiral (growth chain), each chambered. */
/** Vesica ring: n circles on a ring through each other's centres, a triangle in each, a child at the centre. */
export function vesicaRingDoc(n: number, did: number, rr = 0.6): SigilDoc {
  const r = 2 * rr * Math.sin(P / n)
  let d = emptyDoc()
  for (let i = 0; i < n; i++) {
    const a = P / 2 + (2 * P * i) / n
    d = addShape(d, 'circle', { cx: rr * Math.cos(a), cy: rr * Math.sin(a), r }).doc
    d = addShape(d, 'tri', { cx: rr * Math.cos(a), cy: rr * Math.sin(a), R: r * 0.45, rot: a }).doc
  }
  return did >= 0 ? addShape(d, 'sub', { did, cx: 0, cy: 0, r: 0.25, rot: 0 }).doc : d
}

export function spiralDoc(): SigilDoc {
  const q = 8, Rs = 0.8
  let d = addShape(emptyDoc(), 'spiral', { cx: 0, cy: 0, R: Rs, rot: 0, q, w: 1 }).doc
  for (let j = 0; j < 5; j++) {
    const th = (q * P) / 2 - (j * P) / 2, rho = Rs * PHI ** -j
    d = polyAt(d, 'tri', rho * Math.cos(th), rho * Math.sin(th), 0.14 * PHI ** -j, P / 2)
    d = circAt(d, rho * Math.cos(th), rho * Math.sin(th), 0.14 * PHI ** -j)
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

export interface SimOpts {
  /** Expert audit: no discovery waiting, cached candidate analysis, all system research. */
  expert?: boolean
  evalEvery?: number
  reforgeSeconds?: number
  investTools?: boolean
  /** Compare crown yield per full ascension cycle, keeping eligible upper resets. */
  peakAscend?: boolean
  /** Compare prioritizing attainable star-chart unlocks over repeatable upgrades. */
  starFirst?: boolean
  /** Do not spend currency on upgrades excluded by this strategy. */
  skipUpgrades?: string[]
  firstAscTarget?: number
  ascendCap?: number
  unityCap?: number
  ascendRatio?: number
  unityRatio?: number
  goalAware?: boolean
  stopAtEnding?: boolean
  /** Extend the bounded design search without granting resources or unlocks. */
  builders?: Builder[]
  search?: (g: Game) => Builder[]
  onDecide?: (g: Game) => void
  /** Hours to simulate (relative to the start save when given). */
  maxHours?: number
  dt?: number
  /** Seconds between policy decisions (default 5). */
  decideEvery?: number
  stopAtAllStars?: boolean
  naive?: boolean
  /** Serialized save to resume from (segmented simulation). */
  start?: string
  /** Called after every tick (diagnostics). */
  onTick?: (g: Game) => void
}

export function runSim(opts: SimOpts = {}) {
  const g = new Game(opts.start ? deserialize(opts.start) : undefined)
  const dt = opts.dt ?? 1
  const every = opts.decideEvery ?? 5
  const t0 = g.state.life.playTime
  const maxT = t0 + (opts.maxHours ?? 4) * 3600
  const events: SimEvent[] = []
  const log = (what: string) => events.push({ t: g.state.life.playTime, what })
  const docs = new Map<string, SigilDoc>()
  const availSince = new Map<string, number>()
  const namedSamples: Builder[] = opts.expert ? R.named.all().filter(n => n.sample).map(n => {
    const doc = n.sample!()
    return { id: `SAMPLE-${n.id}`, tier: n.minor?.tier ?? 1,
      needs: [...new Set(doc.shapes.map(s => R.primitives.must(s.prim).unlock).filter((id): id is string => !!id))], build: () => doc }
  }) : []
  const builders = [...BUILDERS, ...(opts.builders ?? []), ...namedSamples]
  for (const b of builders) docs.set(b.id, b.build())
  g.bus.on('research:done', ({ id }) => log(`research ${id}`))
  g.bus.on('star:lit', ({ id }) => log(`star ${id}`))
  g.bus.on('named:found', ({ id }) => log(`named ${id}`))
  g.bus.on('rule:mastered', ({ rule, via }) => via === 'explore' && log(`rule ${rule}`))
  g.bus.on('ward:advance', ({ tier }) => log(`ward ${tier}`))
  g.bus.on('ascend', ({ gain }) => log(`ascend +${gain.toString()}`))
  g.bus.on('trial:record', ({ id, score }) => log(`trial ${id} ${score.toPrecision(3)}`))

  const RESEARCH_ORDER = ['r.square', 'r.splitter', 'r.hex', 'r.segment', 'r.amplifier', 'r.ray', 'r.star', 'r.symcap', 'r.fusion', 'r.junction2', 'r.symcap2', 'r.pent', 'r.sub', 'r.symcap3', 'r.arc', 'r.rose', 'r.cycloid', 'r.spiral', 'r.ley', 'r.ley2', 'r.itri']
  if (opts.expert) for (const r of R.research.all()) if (r.branch !== 'deepen' && r.branch !== 'drafting' && !RESEARCH_ORDER.includes(r.id)) RESEARCH_ORDER.push(r.id)
  const trialAt = new Map<string, number>()
  const DRAFTING = R.research.all().filter(r => r.branch === 'drafting').map(r => r.id)
  const DEEPEN = R.research.all().filter(r => r.branch === 'deepen').map(r => r.id)
  // Resuming: re-bind the simulator's own designs by name.
  const byName = (n: string) => Object.values(g.state.designs).find(d => d.name === n)?.id ?? ''
  let designId = byName('sim')
  let current = ''
  const firstReforge = { t: 0 }

  const candidateIds = new WeakMap<SigilDoc, string>()
  const extremeCache = new WeakMap<SigilDoc, { key: string; a: ReturnType<Game['analyzeDoc']> }>()
  const rateOf = (doc: SigilDoc) => {
    let id = candidateIds.get(doc)
    const keepSupply = doc.shapes.some(s => s.prim === 'square') && doc.shapes.some(s => s.prim === 'hex')
    if (opts.expert && keepSupply && !id) { id = g.createDesign('audit candidate', doc); candidateIds.set(doc, id) }
    const ctx = g.ctx()
    const key = opts.expert ? JSON.stringify([ctx.capacity, ctx.precision, ctx.symCap, ctx.junctionCap, g.state.ward, g.state.rules,
      g.modifiers().filter(m => m.stat.startsWith('tune.')), ctx.ins, g.stats.get('sub.depth'),
      doc.shapes.some(s => s.prim === 'sub') ? g.designsKey() : '']) : ''
    const cached = extremeCache.get(doc)
    const a = id ? g.analysisFor(id)! : opts.expert && cached?.key === key ? cached.a : g.analyzeDoc(doc)
    if (opts.expert) extremeCache.set(doc, { key, a })
    const r = generatorRates({ stats: g.stats, analysis: a, k: g.stats.get('k'), ...g.flowUnit() })
    return { a, r }
  }

  // Chapter III: frozen child designs for nesting (a player keeps a library of proven designs).
  const nest = { child: byName('child'), child2: byName('child2') }
  const dynamic: Builder[] = []
  let nestBuilt = false
  const nestSetup = () => {
    if (opts.naive || g.state.ward < 3 || !g.hasResearch('r.sub')) return
    if (nest.child && !nestBuilt) {
      // Resumed save: rebuild the nest references for the saved children.
      nestBuilt = true
      const did = Number(nest.child.slice(1))
      for (const r of [0.45, 0.55, 0.65]) { const id = `N12-${r}`; docs.set(id, nestDoc(did, 12, r)); dynamic.push({ id, tier: 3, delay: 0, needs: ['r.sub'], build: () => docs.get(id)! }) }
      if (nest.child2) { const id = 'N12x2'; docs.set(id, nestDoc(Number(nest.child2.slice(1)), 12, 0.55)); dynamic.push({ id, tier: 3, delay: 0, needs: ['r.sub'], build: () => docs.get(id)! }) }
    }
    if (!nest.child) {
      nestBuilt = true
      nest.child = g.createDesign('child', opts.expert && current ? docs.get(current)! : docs.get('C12')!)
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
    if (opts.expert && nest.child && docs.has('PENT12') && g.hasResearch('r.pent') && g.hasResearch('r.star') && !g.state.flags['sim.child.optimized']) {
      let pick = docs.get('PENT12')!, value = 0
      for (const b of builders) if (b.needs.every(n => g.hasResearch(n)) && (b.tier ?? 1) <= g.state.ward && docs.get(b.id)!.shapes.some(s => s.prim === 'pent')) {
        const doc = docs.get(b.id)!, a = rateOf(doc).a
        if (a.load <= g.stats.get('capacity') && a.total > value) { value = a.total; pick = doc }
      }
      g.saveDesign(nest.child, pick)
      g.state.flags['sim.child.optimized'] = 1
      log(`nest child optimized P=${value.toFixed(1)}`)
    }
    // Chapter IV: curve frames around the best available child.
    if (g.state.ward >= 4 && g.hasResearch('r.rose') && !docs.has('RN6')) {
      const did = Number((nest.child2 || nest.child).slice(1))
      for (const n of [6, 12]) {
        docs.set(`RN${n}`, roseNestDoc(did, n, false)); dynamic.push({ id: `RN${n}`, tier: 4, delay: 1800, needs: ['r.rose'], build: () => docs.get(`RN${n}`)! })
        docs.set(`RL${n}`, roseNestDoc(did, n, true)); dynamic.push({ id: `RL${n}`, tier: 4, delay: 2400, needs: ['r.cycloid'], build: () => docs.get(`RL${n}`)! })
      }
      docs.set('SP5', spiralDoc()); dynamic.push({ id: 'SP5', tier: 4, delay: 1800, needs: ['r.spiral'], build: () => docs.get('SP5')! })
      log('curve designs ready')
    }
    // Chapter VI: the Sri Yantra, bare and with the best child at its bindu.
    if (g.state.ward >= 6 && g.hasResearch('r.itri') && !docs.has('YAN')) {
      const did = Number((nest.child2 || nest.child).slice(1))
      docs.set('YAN', yantraDoc()); dynamic.push({ id: 'YAN', tier: 6, delay: 1800, needs: ['r.itri'], build: () => docs.get('YAN')! })
      for (const r of [0.12, 0.18]) { const id = `YANB${r}`; docs.set(id, yantraDoc({ did, r })); dynamic.push({ id, tier: 6, delay: 2400, needs: ['r.itri'], build: () => docs.get(id)! }) }
      log('yantra designs ready')
      // Album portfolio: styles a player composes for the album (distinct structure-rule triples).
      docs.set('AE4', AETHER_DOC4()); dynamic.push({ id: 'AE4', tier: 6, delay: 3600, needs: ['r.arc'], build: () => docs.get('AE4')! })
      docs.set('RL5', roseNestDoc(did, 5, true)); dynamic.push({ id: 'RL5', tier: 6, delay: 5400, needs: ['r.cycloid'], build: () => docs.get('RL5')! })
      docs.set('VCN12', vesicaRingDoc(12, did)); dynamic.push({ id: 'VCN12', tier: 6, delay: 7200, needs: ['r.sub'], build: () => docs.get('VCN12')! })
      {
        // Pentagon + pentagram with a φ-ratio inner pentagon and the child at the centre (pentad / harmony / echo).
        const PHI = (1 + Math.sqrt(5)) / 2, H = Math.PI / 2
        let d = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: 0.9, rot: H }).doc
        d = addShape(d, 'star', { cx: 0, cy: 0, R: 0.9, rot: H, n: 5, k: 2 }).doc
        d = addShape(d, 'pent', { cx: 0, cy: 0, R: 0.9 / PHI, rot: H }).doc
        d = addShape(d, 'sub', { did, cx: 0, cy: 0, r: 0.3, rot: 0 }).doc
        docs.set('PHN', d); dynamic.push({ id: 'PHN', tier: 6, delay: 4800, needs: ['r.pent', 'r.sub'], build: () => docs.get('PHN')! })
      }
      if (opts.expert) {
        // A portfolio also optimizes the real imported body's radius. Reusing
        // only the production preset's small bindu misses legal, stronger works.
        for (const r of [0.16, 0.32, 0.48, 0.64, 0.85, 0.95]) for (const family of ['VCN', 'RL5', 'RL12', 'PHN', 'YAN'] as const) {
          let d = family === 'VCN' ? vesicaRingDoc(12, did) : family === 'RL5' ? roseNestDoc(did, 5, true)
            : family === 'RL12' ? roseNestDoc(did, 12, true) : family === 'YAN' ? yantraDoc({ did, r }) : docs.get('PHN')!
          d = { ...d, shapes: d.shapes.map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, r } } : s) }
          const id = `PORT-strong-${family}-${r}`
          docs.set(id, d); dynamic.push({ id, tier: 6, needs: ['r.itri', 'r.sub', 'r.cycloid'], build: () => docs.get(id)! })
        }
        // Production and portfolio have different objectives. Strong nesting can dominate the
        // three-rule signature, so search weaker children and radii for compatible album styles.
        const weak = Number(g.createDesign('portfolio weak child', docs.get('F1')!).slice(1))
        for (const r of [0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.64]) for (const family of ['VCN', 'RL5', 'RL12', 'PHN', 'YAN'] as const) {
          let d = family === 'VCN' ? vesicaRingDoc(12, weak) : family === 'RL5' ? roseNestDoc(weak, 5, true)
            : family === 'RL12' ? roseNestDoc(weak, 12, true) : family === 'YAN' ? yantraDoc({ did: weak, r }) : docs.get('PHN')!
          d = { ...d, shapes: d.shapes.map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, did: weak, r } } : s) }
          const id = `PORT-${family}-${r}`
          docs.set(id, d); dynamic.push({ id, tier: 6, needs: ['r.itri', 'r.sub', 'r.cycloid'], build: () => docs.get(id)! })
        }
      }
    }
  }

  let lastEval = -1e9
  let evalWard = 0
  let evalResearch = ''
  let shortlist: string[] = []
  let searched: Builder[] = []
  const curveGallery = new Map<string, string>()
  let leySig = ''
  let albumAt = -1e9
  const unlockedAt = new Map<string, number>()
  g.bus.on('ending', () => log('ENDING'))
  const decide = () => {
    nestSetup()
    // Pick the design maximising condensed mana (re-evaluated every 5 minutes; analysis is costly).
    let best = { id: '', v: -1 }
    const researchKey = g.state.research.filter(id => ['form', 'system'].includes(R.research.get(id)?.branch ?? '')).join('/')
    const changed = opts.expert && (g.state.ward !== evalWard || researchKey !== evalResearch)
    const evalDue = !current || changed || g.state.life.playTime - lastEval >= (opts.evalEvery ?? 300)
    const fullEval = !opts.expert || !shortlist.length || changed || g.state.life.playTime - lastEval >= (opts.evalEvery ?? 300)
    if (evalDue && fullEval) { lastEval = g.state.life.playTime; evalWard = g.state.ward; evalResearch = researchKey }
    if (evalDue && fullEval && opts.search) {
      searched = opts.search(g)
      for (const b of searched) docs.set(b.id, b.build())
    }
    const pool = opts.naive ? BUILDERS.filter(b => b.id === 'F1' || b.id === 'E1' || b.id === 'W1' || b.id === 'A1') : [...builders, ...dynamic, ...searched]
    const ranked: { id: string; v: number }[] = []
    for (const b of evalDue ? pool.filter(b => fullEval || shortlist.includes(b.id) || b.id === 'F1') : []) {
      if (!b.needs.every(n => g.hasResearch(n)) || (b.tier ?? 1) > g.state.ward) continue
      if (!availSince.has(b.id)) availSince.set(b.id, g.state.life.playTime)
      if (!opts.expert && g.state.life.playTime - availSince.get(b.id)! < (b.delay ?? 0)) continue
      const doc = docs.get(b.id)!
      // Extra layers below the current precision add no active geometry; their shorter prefix
      // is already in the sweep. Avoid analyzing these duplicate candidates.
      if (b.id.startsWith('OPT-') && doc.shapes.some(s => (s.prim === 'tri' || s.prim === 'pent') && s.p.R < g.precision() - 1e-9)) continue
      const { a, r } = rateOf(doc)
      g.notice(a)
      if (opts.expert && doc.shapes.some(s => ['arc', 'curve'].includes(R.primitives.get(s.prim)?.family ?? '')) && !curveGallery.has(b.id))
        curveGallery.set(b.id, g.createDesign(`audit curve ability ${b.id}`, doc))
      if (b.id.startsWith('OPT-') && a.load > g.stats.get('capacity')) continue
      let v = 0
      for (const [e, x] of Object.entries(r)) v += x * (R.resources.get(e)?.condense ?? 1) * (e === 'aether' ? g.flowUnit().inv : 1)
      ranked.push({ id: b.id, v })
      if (v > best.v) best = { id: b.id, v }
    }
    if (evalDue && fullEval) shortlist = ranked.sort((a, b) => b.v - a.v).slice(0, 6).map(x => x.id)
    if (best.id && best.id !== current) {
      if (!designId) designId = g.createDesign('sim', docs.get(best.id)!)
      else g.saveDesign(designId, docs.get(best.id)!)
      current = best.id
      if (g.state.ward >= 4) log(`design ${best.id} P=${g.bestDesignP().toFixed(0)}`)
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
    bp.nodes = bp.nodes.filter(n => n.type !== 'sigil' && n.type !== 'splitter' && n.type !== 'fusion')
    const slots = g.slotsMax()
    const elDocs: Record<string, string> = { earth: 'E1', water: 'W1', wind: 'A1', fire: 'F3' }
    const aetherSlot = !opts.naive && g.state.ward >= 3 && g.hasResearch('r.pent') && slots >= 3 ? slots - 1 : -1
    if (aetherSlot >= 0 && !g.state.designs['el-aether']) {
      g.state.designs['el-aether'] = { id: 'el-aether', name: 'el-aether', doc: AETHER_DOC(), rev: 1, history: [], created: 0, updated: 0 }
      g.state.designOrder.push('el-aether')
    }
    if (aetherSlot >= 0 && g.hasResearch('r.arc') && g.state.designs['el-aether'].name !== 'el-aether4') {
      const a4 = AETHER_DOC4()
      if ((rateOf(a4).r.aether ?? 0) > (rateOf(g.state.designs['el-aether'].doc).r.aether ?? 0)) g.saveDesign('el-aether', a4), g.state.designs['el-aether'].name = 'el-aether4'
    }
    if (opts.expert && aetherSlot >= 0 && evalDue && fullEval) {
      let v = rateOf(g.state.designs['el-aether'].doc).r.aether ?? 0
      for (const b of pool) if (b.needs.every(n => g.hasResearch(n)) && (b.tier ?? 1) <= g.state.ward) {
        const doc = docs.get(b.id)!, result = rateOf(doc)
        if (b.id.startsWith('OPT-') && result.a.load > g.stats.get('capacity')) continue
        const r = result.r.aether ?? 0
        if (r > v) { v = r; g.saveDesign('el-aether', doc); g.state.designs['el-aether'].name = 'el-aether4' }
      }
    }
    for (let i = 0; i < slots; i++) {
      let did = i === aetherSlot ? 'el-aether' : designId
      // With two or more slots, slot 0 always carries the main mana line.
      const el = slots === 1 ? needEl[0] : i === 0 ? undefined : needEl[i - 1]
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
      const altarSlot = aetherSlot === slots - 1 ? slots - 2 : slots - 1
      const toAltar = altar && (nextR ? (slots === 1 ? g.state.res.insight.lt(nextR.cost.insight ?? 0) && g.state.life.playTime % 60 < 30 : i === altarSlot) : tail && i === altarSlot)
      for (const p of ports) {
        if (did === 'el-aether') { bp.links.push({ id: `l${nid}${p.id}`, from: nid, fromPort: p.id, to: cond.id, toPort: 'in' }); continue }
        if (did !== designId) continue // element nodes store their output
        bp.links.push({ id: `l${nid}${p.id}`, from: nid, fromPort: p.id, to: toAltar ? altar!.id : cond.id, toPort: 'in' })
      }
    }
    g.setBlueprint(bp)
    // Chapter V: lay the nodes out on the richest ley configuration the line cap allows.
    if (g.leyOpen()) {
      const cap = Math.floor(g.stats.get('ley.lines'))
      const gens = bp.nodes.filter(n => n.type === 'sigil').map(n => n.id)
      const aux = bp.nodes.filter(n => n.type !== 'sigil').map(n => n.id)
      const sig = `${cap}:${gens.length}:${aux.length}`
      if (sig !== leySig) {
        leySig = sig
        const lay = bestLayout(cap, gens.length + aux.length)
        if (lay) {
          const pos: Record<string, { x: number; y: number }> = {}
          ;[...gens, ...aux].forEach((id, i) => { pos[id] = lay.pts[i] })
          g.setLey({ pos, lines: lay.lines })
          log(`ley ${lay.id} lines=${lay.lines.length}/${cap} mean=${g.ley().mean.toFixed(2)} named=${g.ley().named.join('+')} seal×${g.leySealFactor().toFixed(2)}`)
        }
      }
    }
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
    if (opts.starFirst) for (const s of R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => a.cost - b.cost)) g.lightStar(s.id)
    let bought = true
    let guard = 0
    const saving = false
    while (bought && guard++ < 50) {
      bought = false
      const ups = R.upgrades.all().filter(u => !opts.skipUpgrades?.includes(u.id) && u.visible(g.state) && !g.upgradeMaxed(u.id))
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
    // A lower reset must not erase an already reachable chapter/ascension/unity objective.
    const plannedUnityRatio = opts.goalAware && g.state.ward < 5 ? 0 : opts.unityRatio ?? 0.35
    // Pay for the next chapter ability before resetting its working resources.
    // A logarithmic prestige curve makes a lifetime-share target a poor stopping rule.
    const focusResearch = opts.investTools && g.state.ward >= 4 && ['r.arc', 'r.rose', 'r.cycloid', 'r.spiral'].some(id => !g.hasResearch(id))
      || g.state.ward >= 4 && !g.unityDesignOk()
      || g.state.ward >= 5 && (!g.leyOpen() || !g.hasResearch('r.ley2'))
      || g.state.ward >= 6 && !g.hasResearch('r.itri')
      || g.state.ward >= 6 && Boolean(g.state.flags['sim.albumNeedResearch'])
        && ['r.d.concur', 'r.d.coaxis'].some(id => g.researchReady(id))
    const savingRun = opts.goalAware && focusResearch && g.canAscend()
    const needLeyAbility = opts.goalAware && g.state.ward >= 5 && !g.state.flags['ability.ley']
    const upperReady = !savingRun && !needLeyAbility
    const holdRun = opts.goalAware && (
      savingRun || upperReady && g.canAscend() && (opts.peakAscend || g.ascendGain().gte(g.state.life.crownTotal.mul(opts.ascendRatio ?? 0.5).min(opts.ascendCap ?? 30).max(g.state.life.ascensions ? 3 : opts.firstAscTarget ?? 3)))
      || g.canAdvanceWard()
      || upperReady && g.canUnify() && g.unityGain().gte(g.state.life.sealTotal.mul(plannedUnityRatio).min(opts.unityCap ?? 8).max(1)))
    if (g.canReforge() && !holdRun) {
      const gain = g.reforgeGain()
      const total = g.state.life.stardustTotal
      const rate = g.reforgeRate().max(1e-300).log10().toNumber()
      const peak = (g.state.flags['sim.peak'] ?? -300)
      if (rate > peak) g.state.flags['sim.peak'] = rate
      // Past the peak, or after 30 minutes (stardust bought now compounds through the star chart).
      const ch2 = g.state.ward >= 2 && (opts.reforgeSeconds !== undefined ? g.state.run.time >= opts.reforgeSeconds : g.state.run.time > 180 && (rate < peak + Math.log10(0.95) || g.state.run.time > 30 * 60))
      if (ch2 || (g.state.ward < 2 && (g.state.life.reforges === 0 || gain.gte(total.mul(0.6).max(3)) || g.state.run.time > 40 * 60))) {
        g.state.flags['sim.peak'] = -300
        if (!firstReforge.t) firstReforge.t = g.state.life.playTime
        log(`reforge +${gain.toString()} (run ${(g.state.run.time / 60).toFixed(1)} min)`)
        g.reforge()
        current = ''
      }
    }
    // Ward tier: advance as soon as the gate is met.
    if (g.canAdvanceWard()) g.advanceWard()
    // Newly unlocked templates may improve fixed-baseline geometric records.
    if (g.state.ward >= 2) for (const t of R.trials.all()) {
      if (!g.trialOpen(t.id)) continue
      if (g.state.life.playTime - (trialAt.get(t.id) ?? -1e9) < 1200) continue
      trialAt.set(t.id, g.state.life.playTime)
      const mk = TRIAL_DOCS[t.id]
      if (mk) { const doc = mk(); if (doc.shapes.every(s => g.isUnlocked('prim', s.prim))) g.submitTrial(t.id, doc) }
      if (opts.expert) for (const b of pool) {
        if (!b.needs.every(n => g.hasResearch(n)) || (b.tier ?? 1) > g.state.ward) continue
        const doc = docs.get(b.id)!
        if (t.maxShapes !== undefined && doc.shapes.length > t.maxShapes) continue
        if (t.prims && doc.shapes.some(s => !t.prims!.includes(s.prim))) continue
        if (t.cores !== undefined && doc.shapes.filter(s => ['tri', 'itri', 'square', 'hex', 'pent'].includes(s.prim)).length > t.cores) continue
        g.submitTrial(t.id, doc)
      }
    }
    // Unity: as soon as it pays; later cycles when the gain is at least half of all seals so far.
    if (upperReady && g.canUnify()) {
      const gain = g.unityGain()
      if (gain.gte(g.state.life.sealTotal.mul(plannedUnityRatio).min(opts.unityCap ?? 8).max(1))) {
        log(`unity +${gain.toString()}`); g.unify(); current = ''; g.state.flags['sim.peak'] = -300
        g.state.flags['sim.ascAt'] = g.state.life.playTime
        delete g.state.flags['sim.ascPeak']; delete g.state.flags['sim.ascReadyAt']
      }
    }
    // Ascension: when the gain is at least half of everything earned so far (min 3).
    if (upperReady && g.canAscend()) {
      const gain = g.ascendGain()
      let ready = gain.gte(g.state.life.crownTotal.mul(opts.ascendRatio ?? 0.5).min(opts.ascendCap ?? 30).max(g.state.life.ascensions ? 3 : opts.firstAscTarget ?? 3))
      if (opts.peakAscend) {
        ready = false
        const minimum = g.state.life.ascensions ? 3 : opts.firstAscTarget ?? 3
        if (gain.gte(minimum)) {
          const time = g.state.life.playTime
          const rate = gain.toNumber() / Math.max(1, time - (g.state.flags['sim.ascAt'] ?? 0))
          const peak = Math.max(rate, g.state.flags['sim.ascPeak'] ?? 0)
          g.state.flags['sim.ascPeak'] = peak
          const at = g.state.flags['sim.ascReadyAt'] ?? time
          g.state.flags['sim.ascReadyAt'] = at
          ready = gain.gte(Math.max(minimum, opts.ascendCap ?? 30)) || rate < peak * 0.95 || time - at >= 1800
        }
      }
      if (ready) {
        g.ascend(); current = ''
        g.state.flags['sim.ascAt'] = g.state.life.playTime
        delete g.state.flags['sim.ascPeak']; delete g.state.flags['sim.ascReadyAt']
      }
    }
    // Album: every 30 minutes, enshrine the strongest eligible library design.
    if (albumOpen(g) && g.state.life.playTime - albumAt >= 300) {
      albumAt = g.state.life.playTime
      // New works first, choosing the style that blocks the fewest other candidates; otherwise
      // replace an enshrined work with a stronger version.
      // A player plans the album as a portfolio: collect every eligible style (best P per signature),
      // find the largest set whose signatures pairwise share at most one rule (with a Sri Yantra),
      // retire works outside that set, then enshrine the missing ones or upgrade existing ones.
      const pool = new Map<string, { did: string; P: number; sig: string[]; yantra: boolean }>()
      for (const b of [...builders, ...dynamic, ...searched]) {
        if (!b.needs.every(n => g.hasResearch(n)) || (b.tier ?? 1) > g.state.ward || !docs.has(b.id)) continue
        if (!opts.expert && g.state.life.playTime - (unlockedAt.get(b.id) ?? g.state.life.playTime) < (b.delay ?? 0)) { if (!unlockedAt.has(b.id)) unlockedAt.set(b.id, g.state.life.playTime); continue }
        const key = `alb-${b.id}`
        let did = byName(key)
        if (!did) did = g.createDesign(key, docs.get(b.id)!)
        const c = albumCheck(g, did)
        if (!c || !c.reqs.filter(r => ['album.req.generator', 'album.req.sig', 'album.req.P'].includes(r.key)).every(r => r.ok)) continue
        const k = c.sig.slice().sort().join('/')
        const prev = pool.get(k)
        if (!prev || c.P > prev.P) pool.set(k, { did, P: c.P, sig: c.sig, yantra: c.named.includes('named.yantra') })
      }
      for (const e of g.state.album) {
        const k = e.sig.slice().sort().join('/')
        if (!pool.has(k)) pool.set(k, { did: e.did, P: e.P, sig: e.sig, yantra: e.named.includes('named.yantra') })
      }
      const rows = [...pool.entries()].map(([k, v]) => ({ k, ...v })).sort((a, b) => Number(b.yantra) - Number(a.yantra) || b.P - a.P)
      const okPair = (x: string[], y: string[]) => x.filter(r => y.includes(r)).length <= C6ALB.overlap
      const have = new Set(g.state.album.map(e => e.sig.slice().sort().join('/')))
      let best: typeof rows = []
      let bestScore = -1
      const limit = Math.min(albumSlotsOpen(g), opts.stopAtEnding ? C6ALB.ending : C6ALB.slots)
      let finished = false
      let visits = 0
      const score = (cur: typeof rows) => cur.length * 1e6 + cur.filter(r => have.has(r.k)).length * 1e3 + cur.reduce((t, r) => t + Math.log10(r.P), 0)
      const rec = (remaining: typeof rows, cur: typeof rows) => {
        if (finished) return
        // Expert template pools can contain many incompatible signatures. Bound the
        // search work per decision; every selected entry is still checked by the game.
        if (opts.expert && ++visits > 100000) return
        if (cur.length + remaining.length < best.length) return
        if (!remaining.length || cur.length === limit) {
          if (cur.some(r => r.yantra) || !rows.some(r => r.yantra)) { const sc = score(cur); if (sc > bestScore) { bestScore = sc; best = cur.slice() } }
          if (opts.stopAtEnding && cur.length >= C6ALB.ending && cur.some(r => r.yantra)) finished = true
          return
        }
        const [first, ...rest] = remaining
        cur.push(first); rec(rest.filter(r => okPair(first.sig, r.sig)), cur); cur.pop()
        rec(rest, cur)
      }
      rec(rows, [])
      // If the existing portfolio cannot finish, preserve workshop resources for
      // its remaining geometric research instead of repeatedly erasing them.
      g.state.flags['sim.albumNeedResearch'] = best.length < Math.min(albumSlotsOpen(g), C6ALB.ending) ? 1 : 0
      const want = new Set(best.map(r => r.k))
      if (best.length > g.state.album.length) {
        for (const e of [...g.state.album]) if (!want.has(e.sig.slice().sort().join('/'))) { unenshrine(g, e.id); log(`album -${e.name}`) }
        for (const r of best) if (!g.state.album.some(e => e.sig.slice().sort().join('/') === r.k)) {
          if (enshrine(g, r.did)) log(`album +${g.state.designs[r.did].name} P=${r.P.toFixed(0)} n=${g.state.album.length}`)
        }
      } else {
        // Upgrade: a stronger design of an enshrined style replaces its entry.
        for (const e of g.state.album) {
          const r = pool.get(e.sig.slice().sort().join('/'))
          if (r && r.did !== e.did && r.P > e.P * 1.05) { unenshrine(g, e.id); if (enshrine(g, r.did)) log(`album ~${g.state.designs[r.did].name} P=${r.P.toFixed(0)} n=${g.state.album.length}`); break }
          if (r && r.did === e.did) { const c = albumCheck(g, e.did); if (c?.ok && c.replaces) { enshrine(g, e.did); break } }
        }
      }
    }
    // Stars cheapest first (each chart pays with its own currency).
    const stars = R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => a.cost - b.cost)
    for (const s of stars) g.lightStar(s.id)
    opts.onDecide?.(g)
  }

  let acc = 0
  const milestones: Record<string, number> = {}
  const samples: string[] = []
  let nextSample = t0
  while (g.state.life.playTime < maxT) {
    acc += dt
    // Decimal tick sizes such as 0.1 must not turn a 5 s decision into 5.1 s.
    if (acc + 1e-9 >= every) { acc = Math.max(0, acc - every); decide() }
    // The workshop familiar buys every workshop upgrade, so the player turns it
    // off when using a selective purchase strategy. Stars may turn it back on.
    if (opts.skipUpgrades?.some(id => R.upgrades.get(id)?.group === 'workshop')) g.state.familiars['fam.workshop'] = false
    if (opts.skipUpgrades?.some(id => R.upgrades.get(id)?.group === 'element')) g.state.familiars['fam.element'] = false
    g.tick(dt)
    opts.onTick?.(g)
    if (opts.stopAtEnding && g.state.flags['ending']) break
    if (g.state.life.playTime >= nextSample) {
      nextSample += 1800
      const u = g.state.upgrades
      samples.push(`${(g.state.life.playTime / 3600).toFixed(1)}h w${g.state.ward} ins=${(g.state.res.insight ?? new Decimal(0)).max(1).log10().toFixed(1)} alb=${g.state.album.length} runM=${g.state.run.manaTotal.max(1).log10().toFixed(1)} dust=${g.state.res.stardust.max(1).log10().toFixed(1)} dustTot=${g.state.life.stardustTotal.max(1).log10().toFixed(1)} forge=${u['f.fire'] ?? 0}/${u['f.cap'] ?? 0}/${u['f.k'] ?? 0} k=${g.stats.get('k').toFixed(2)} P=${g.bestDesignP().toFixed(1)} stars=${g.state.stars.length} crown=${g.state.life.crownTotal.toString()} reforges=${g.state.life.reforges} aether=${g.state.res.aether.max(1).log10().toFixed(1)} seal=${g.state.life.sealTotal.toString()} un=${g.state.life.unities} ley=${g.leyOpen() ? g.ley().mean.toFixed(1) + "/" + Math.floor(g.stats.get("ley.lines")) : "-"} design=${current}`)
    }
    for (const [k, th] of [['mana 1e3', 1e3], ['mana 1e4', 1e4], ['mana 1e5', 1e5], ['mana 1e6', 1e6]] as const) {
      if (!milestones[k] && g.state.run.manaTotal.gte(th) && g.state.life.reforges === 0) { milestones[k] = g.state.life.playTime; log(k) }
    }
    if (opts.stopAtAllStars !== false && g.state.stars.length === R.stars.all().filter(s => (s.sky ?? 'I') === 'I').length && g.state.ward < 2 && !R.wardTiers.all().length) { log('all stars'); break }
  }
  return { samples, events, firstReforge: firstReforge.t, game: g, stardust: g.state.life.stardustTotal as Decimal }
}
