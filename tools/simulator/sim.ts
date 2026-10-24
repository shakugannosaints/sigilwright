/**
 * Headless pacing simulator. Plays the real Game with a scripted "competent player" policy:
 * builds reference designs as research allows, fills node slots, routes flows to the condenser
 * and altar, buys research/upgrades greedily, reforges and lights stars.
 */
import { bestLayout } from './ley_layouts'
import { yantraDoc } from './yantra'
import { albumCheck, albumMethodShare, albumNextStage, albumOpen, albumSlot, albumSlotsOpen, albumThreshold, enshrine, graduationCount, GRADUATION_TASKS } from '../../src/content/economy/chapter6'
import { BAL as BAL_ALB } from '../../src/content/economy/balance'
const C6ALB = BAL_ALB.ch6.album
import Decimal from 'break_eternity.js'
import { compactAbilityLibrary, keepAbilityDesign, keepProductionDesign } from './ability-library'
import '../../src/content'
import { R } from '../../src/core/registry'
import { Game, designP } from '../../src/core/economy/game'
import { addShape, applyConstruct, sameDoc } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { generatorRates } from '../../src/content/economy/nodes'
import { deserialize } from '../../src/core/save/save'
import { graduationHex, graduationSamples } from '../../src/content/testing/graduationPresets'
import { createSubarraySample } from '../../src/content/economy/subarray-samples'
import { automaticUnityEnabled, growthTarget, purchaseForGoals, type StrategyConfig } from './strategy'
import { growthPortfolio } from './growth-designs'
import { retainCandidateAnalyses } from './retained-analysis'

const P = Math.PI
const PHI = (1 + Math.sqrt(5)) / 2

/** A newly earned work reward is a concrete higher-layer goal, before any reset. */
export function claimableAlbumReward(g: Game): boolean {
  if (!albumOpen(g)) return false
  return Object.values(g.state.designs).some(d => {
    const match = /^alb-GRAD-(\d+)(?:-|$)/.exec(d.name)
    if (!match) return false
    const slot = Number(match[1])
    if (slot >= GRADUATION_TASKS.length) return false
    const stage = albumNextStage(g, slot)
    if (g.state.flags[`album.${slot}.${stage}`]) return false
    const check = albumCheck(g, d.id, slot, stage)
    return Boolean(check?.ok && !g.state.flags[`album.${slot}.${check.stage}`])
  })
}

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
  { id: 'F3', delay: 480, needs: [], build: () => { const t = tri(emptyDoc()); const d = tri(t.doc, 1, P / 2 + P / 3).doc; return applyConstruct(d, t.id, 'incircle').doc } },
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

/** The editable entry sample demonstrates the current useful-subarray gate.
 * Its factory checks learned primitives and saves the referenced child first. */
export function nestingAbilityDoc(g: Game): SigilDoc | undefined {
  const ids = createSubarraySample(g, 'fire', 1)
  return ids.length > 1 ? g.state.designs[ids.at(-1)!].doc : undefined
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
  strategy?: StrategyConfig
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
  /** Diagnostic stage stop; never counted as full campaign acceptance. */
  stopAtWard?: number
  /** Extend the bounded design search without granting resources or unlocks. */
  builders?: Builder[]
  search?: (g: Game) => Builder[]
  onDecide?: (g: Game) => void
  /** Configure real delivery before evaluating purchases and reset goals. */
  onConfigure?: (g: Game) => void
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
  if (opts.expert || opts.strategy) retainCandidateAnalyses(g)
  const abilityLibrary = compactAbilityLibrary(g)
  const dt = opts.dt ?? 1
  const every = opts.decideEvery ?? opts.strategy?.decisionSeconds ?? 5
  const t0 = g.state.life.playTime
  const maxT = t0 + (opts.maxHours ?? 4) * 3600
  const cachedAnalysis = Boolean(opts.expert || opts.strategy)
  let restoreCrownLevel = 0
  let restoreManaRate = new Decimal(0)
  const settleUnity = g.unify.bind(g)
  g.unify = () => {
    if (g.canUnify()) {
      restoreCrownLevel = g.state.upgrades['u.crown.force'] ?? 0
      restoreManaRate = g.rate('mana')
    }
    return settleUnity()
  }
  const resetPeaks = { ascend: { serial: -1, max: new Decimal(0), at: t0 }, unity: { serial: -1, max: new Decimal(0), at: t0 } }
  const policyReady = (layer: 'ascend' | 'unity') => {
    if (g.automationProtected(layer)) return false
    const gain = layer === 'ascend' ? g.ascendGain() : g.unityGain()
    if (opts.strategy?.resetPolicy === 'short') return gain.gte(1)
    if (layer === 'ascend' && (g.crownRebuildCost().gt(0) || !g.recoveryInvestmentsReady()))
      return g.automaticResetReady('ascend')
    if (layer === 'unity' && !g.recoveryInvestmentsReady()) return false
    const funded = gain.gte(growthTarget(g, layer))
    if (opts.strategy?.resetPolicy !== 'peak') return funded
    const serial = layer === 'ascend' ? g.state.life.ascensions : g.state.life.unities
    const peak = resetPeaks[layer], now = g.state.life.playTime
    if (serial !== peak.serial) { peak.serial = serial; peak.max = new Decimal(0); peak.at = now }
    const rate = gain.div(Math.max(1, layer === 'ascend' ? g.state.run.time : now - peak.at))
    const ready = funded && rate.lt(peak.max.mul(.95))
    peak.max = peak.max.max(rate)
    return ready
  }
  const events: SimEvent[] = []
  const log = (what: string) => events.push({ t: g.state.life.playTime, what })
  const docs = new Map<string, SigilDoc>()
  const availSince = new Map<string, number>()
  const namedSamples: Builder[] = opts.expert ? R.named.all().filter(n => n.sample).map(n => {
    const doc = n.sample!()
    // Catalogue groups do not delay discoveries. The sample must also be
    // drawable with actual tools; its strokes never replace the declared gate.
    const prims = [...n.progress.primitives, ...doc.shapes.map(s => s.prim)]
    return { id: `SAMPLE-${n.id}`, tier: 1,
      needs: [...new Set(prims.map(id => R.primitives.must(id).unlock).filter((id): id is string => !!id))], build: () => doc }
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
  if (opts.expert || opts.strategy) for (const r of R.research.all()) if (r.branch !== 'deepen' && r.branch !== 'drafting' && !RESEARCH_ORDER.includes(r.id)) RESEARCH_ORDER.push(r.id)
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
    if (opts.expert && keepSupply && !id) { id = keepProductionDesign(g,abilityLibrary,doc); candidateIds.set(doc, id) }
    const ctx = g.ctx()
    const key = cachedAnalysis ? JSON.stringify([ctx.capacity, ctx.precision, ctx.symCap, ctx.junctionCap, g.state.ward, g.state.rules,
      g.modifiers().filter(m => m.stat.startsWith('tune.')), ctx.ins, g.stats.get('sub.depth'),
      g.stats.get('sub.eff'), g.referencedDesignKey(doc)]) : ''
    const cached = extremeCache.get(doc)
    const a = cachedAnalysis && cached?.key === key ? cached.a : id ? g.analysisFor(id)! : g.analyzeDoc(doc)
    if (cachedAnalysis) extremeCache.set(doc, { key, a })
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
    if (!nest.child2 && g.economicSubDepth() >= 2) {
      nest.child2 = g.createDesign('child2', nestDoc(Number(nest.child.slice(1)), 12, 0.55))
      const id = 'N12x2'
      docs.set(id, nestDoc(Number(nest.child2.slice(1)), 12, 0.55))
      dynamic.push({ id, tier: 3, delay: 1800, needs: ['r.sub'], build: () => docs.get(id)! })
      log('nest child2 saved')
    }
    if (!docs.has('NEST-ability')) {
      const doc = nestingAbilityDoc(g)
      if (doc) {
        docs.set('NEST-ability', doc)
        dynamic.push({ id: 'NEST-ability', tier: 3, needs: ['r.sub'], build: () => doc })
      }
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
      const portfolioChild = g.createDesign('graduation reference child', graduationHex(4))
      for (const work of graduationSamples(Number(portfolioChild.slice(1)))) {
        const id = `GRAD-${work.slot}`
        docs.set(id, work.doc)
        dynamic.push({ id, tier: 6, needs: ['r.itri', 'r.sub', 'r.rose'], build: () => work.doc })
      }
      if (opts.strategy?.growthSearch) for (const [slot, doc] of growthPortfolio(g).entries()) {
        const id = `GRAD-${slot}-manual`
        docs.set(id, doc); dynamic.push({ id, tier: 6, needs: ['r.itri', 'r.sub', 'r.rose'], build: () => doc })
      }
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
      if (opts.expert && !opts.strategy) {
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
  const nestedGallery = new Map<string, string>()
  let leySig = ''
  let albumAt = -1e9
  const unlockedAt = new Map<string, number>()
  g.bus.on('ending', () => log('ENDING'))
  const configureFamiliars = () => {
    if (opts.skipUpgrades?.some(id => R.upgrades.get(id)?.group === 'workshop')) g.state.familiars['fam.workshop'] = false
    if (opts.skipUpgrades?.some(id => R.upgrades.get(id)?.group === 'element')) g.state.familiars['fam.element'] = false
    g.state.familiars['fam.ascend'] = false
    g.state.familiars['fam.crown'] = false
    g.state.familiars['fam.unity'] = false
    if (opts.strategy) {
      g.state.familiars['fam.unity'] = automaticUnityEnabled(g, opts.strategy)
      g.state.familiars['fam.ascend'] = Boolean(opts.strategy.automaticAscend && g.state.life.unities > 0 &&
        (!g.recoveryInvestmentsReady() || (g.state.upgrades['u.crown.force'] ?? 0) < restoreCrownLevel || g.rate('mana').lt(restoreManaRate)))
      g.state.familiars['fam.crown'] = g.state.familiars['fam.ascend']
      g.state.familiars['fam.clock'] = false
      for (const id of ['fam.workshop', 'fam.element', 'fam.scribe', 'fam.forge', 'fam.chart', 'fam.ink', 'fam.condense', 'fam.insight']) g.state.familiars[id] = true
    }
  }
  const decide = () => {
    // Simulate the player's explicit free collection after tools become available.
    for (const id of g.namedDiscoveryIds()) g.collectNamed(id)
    for (const id of g.namedDiscoveryIds(true)) g.collectNamed(id, true)
    nestSetup()
    // Pick the design maximising condensed mana (re-evaluated every 5 minutes; analysis is costly).
    let best = { id: '', v: new Decimal(-1) }
    let bestInsight = { id: '', v: new Decimal(-1) }
    const resourceSources = new Map<string, { id: string; rate: Decimal }>()
    const researchKey = g.state.research.filter(id => ['form', 'system'].includes(R.research.get(id)?.branch ?? '')).join('/')
    const changed = cachedAnalysis && (g.state.ward !== evalWard || researchKey !== evalResearch)
    const evalDue = !current || changed || g.state.life.playTime - lastEval >= (opts.evalEvery ?? 300)
    const fullEval = !cachedAnalysis || !shortlist.length || changed || g.state.life.playTime - lastEval >= (opts.evalEvery ?? 300)
    if (evalDue && fullEval) { lastEval = g.state.life.playTime; evalWard = g.state.ward; evalResearch = researchKey }
    if (evalDue && fullEval && opts.search) {
      searched = opts.search(g)
      for (const b of searched) docs.set(b.id, b.build())
    }
    let pool = opts.naive ? BUILDERS.filter(b => b.id === 'F1' || b.id === 'E1' || b.id === 'W1' || b.id === 'A1') : [...builders, ...dynamic, ...searched]
    if (opts.strategy?.growthSearch && g.hasResearch('r.ins')) pool = pool.flatMap(b => [b, ...['ABC', 'QRS', 'XYZ'].map(word => {
      const id = `${b.id}-INS-${word}`
      if (!docs.has(id)) docs.set(id, { ...docs.get(b.id)!, ins: { text: `${word} `.repeat(12) } })
      return { ...b, id, build: () => docs.get(id)! }
    })])
    const ranked: { id: string; v: Decimal }[] = []
    for (const b of evalDue ? pool.filter(b => fullEval || shortlist.includes(b.id) || b.id === 'F1') : []) {
      if (!b.needs.every(n => g.hasResearch(n)) || (b.tier ?? 1) > g.state.ward) continue
      if (docs.get(b.id)!.shapes.some(s => !s.guide && !g.isUnlocked('prim', s.prim))) continue
      if (!availSince.has(b.id)) availSince.set(b.id, g.state.life.playTime)
      if (!cachedAnalysis && g.state.life.playTime - availSince.get(b.id)! < (b.delay ?? 0)) continue
      const doc = docs.get(b.id)!
      const { a, r } = rateOf(doc)
      g.notice(a)
      for (const n of a.named) g.collectNamed(n.id)
      if (opts.strategy && doc.shapes.some(s => s.prim === 'sub') && !nestedGallery.has(b.id))
        nestedGallery.set(b.id, keepAbilityDesign(g,abilityLibrary,`audit nesting ability ${b.id}`,doc))
      if (opts.expert && doc.shapes.some(s => ['arc', 'curve'].includes(R.primitives.get(s.prim)?.family ?? '')) && !curveGallery.has(b.id))
        curveGallery.set(b.id, keepAbilityDesign(g,abilityLibrary,`audit curve ability ${b.id}`,doc))
      let v = new Decimal(0)
      for (const [e, x] of Object.entries(r)) v = v.add(new Decimal(x).mul(R.resources.get(e)?.condense ?? 1))
      ranked.push({ id: b.id, v })
      if (v.gt(best.v)) best = { id: b.id, v }
      const ordinary = Object.entries(r).filter(([id]) => id !== 'aether')
      const kinds = ordinary.filter(([, rate]) => new Decimal(rate).mul(g.flowUnit().unit).gt('1e-9')).length
      const insight = ordinary.reduce((sum, [, rate]) => sum.add(rate), new Decimal(0))
        .mul(BAL_ALB.altar.ratio * (1 + BAL_ALB.altar.perKind * Math.max(0, kinds - 1)))
      if (a.kind === 'generator' && insight.gt(bestInsight.v)) bestInsight = { id: b.id, v: insight }
      if (a.kind === 'generator') for (const id of ['fire', 'earth', 'water', 'wind'] as const) {
        const rate = new Decimal(r[id] ?? 0)
        if (rate.gt(0) && rate.gt(resourceSources.get(id)?.rate ?? 0)) resourceSources.set(id, { id: b.id, rate })
      }
    }
    if (evalDue && fullEval) shortlist = ranked.sort((a, b) => b.v.cmp(a.v)).slice(0, 6).map(x => x.id)
    if (best.id && best.id !== current) {
      if (!designId) designId = g.createDesign('sim', docs.get(best.id)!)
      else if (!sameDoc(g.state.designs[designId].doc, docs.get(best.id)!)) g.saveDesign(designId, docs.get(best.id)!)
      current = best.id
      if (g.state.ward >= 4) log(`design ${best.id} P=${g.bestDesignP().toFixed(0)}`)
    }
    if (opts.strategy?.growthSearch && bestInsight.id) {
      const doc = docs.get(bestInsight.id)!, id = byName('audit insight source')
      if (!id) g.createDesign('audit insight source', doc)
      else if (!sameDoc(g.state.designs[id].doc, doc)) g.saveDesign(id, doc)
    }
    if (opts.strategy?.growthSearch) for (const [currency, best] of resourceSources) {
      const doc = docs.get(best.id)!, name = `audit resource source ${currency}`, id = byName(name)
      if (!id) g.createDesign(name, doc)
      else if (!sameDoc(g.state.designs[id].doc, doc)) g.saveDesign(id, doc)
    }
    // Wanted currencies for the next research.
    const nextR = RESEARCH_ORDER.map(id => R.research.get(id)!).find(r => g.researchReady(r.id))
    const needEl = nextR ? Object.keys(nextR.cost).filter(k => k !== 'insight' && g.state.res[k].lt(nextR.cost[k])) : []
    const nextInsight = nextR ? nextR.cost.insight ?? 0 : 0
    // The learned altar is placed by the simulated player, just as in the
    // palette. Unlocking alone no longer creates it in the game.
    if (g.isUnlocked('node', 'altar') && !g.state.blueprint.nodes.some(n => n.type === 'altar')) {
      const condenser = g.state.blueprint.nodes.find(n => n.type === 'condenser')
      g.addNode('altar', condenser?.x ?? 520, (condenser?.y ?? 220) + 170)
    }
    // Rebuild the blueprint
    const bp = { nodes: g.state.blueprint.nodes.map(n => ({ ...n })), links: [] as import('../../src/core/graph/types').BPLink[] }
    const previousAetherSlots = g.state.blueprint.nodes.filter(n => n.design === 'el-aether').length || 1
    const previousAetherRate = g.rate('aether'), previousInsightRate = g.rate('insight')
    bp.links = []
    const cond = bp.nodes.find(n => n.type === 'condenser')!
    const altar = bp.nodes.find(n => n.type === 'altar')
    bp.nodes = bp.nodes.filter(n => n.type !== 'sigil' && n.type !== 'splitter' && n.type !== 'fusion')
    const slots = g.slotsMax()
    const elDocs: Record<string, string> = { earth: 'E1', water: 'W1', wind: 'A1', fire: 'F3' }
    const aetherSlot = !opts.naive && g.state.ward >= 3 && g.hasResearch('r.pent') && slots >= 3 ? slots - 1 : -1
    let aetherSlots = aetherSlot >= 0 ? 1 : 0
    if (aetherSlot >= 0 && opts.strategy) {
      const goal = R.research.all().filter(r => ['system', 'form'].includes(r.branch) && g.researchReady(r.id))
        .sort((a, b) => g.timeToAfford(g.researchCost(a.id)) - g.timeToAfford(g.researchCost(b.id)))[0]
      const cost = goal ? g.researchCost(goal.id) : {}
      if (cost.aether?.gt(g.state.res.aether)) {
        const aRate = previousAetherRate.div(previousAetherSlots).max('1e-30')
        const iRate = previousInsightRate.div(Math.max(1, slots - previousAetherSlots - 1)).max('1e-30')
        const aTime = cost.aether.sub(g.state.res.aether).div(aRate)
        const iTime = (cost.insight ?? new Decimal(0)).sub(g.state.res.insight).max(0).div(iRate)
        aetherSlots = Math.max(1, Math.min(slots - 2, Math.ceil(aTime.div(aTime.add(iTime)).mul(slots - 1).toNumber())))
      }
    }
    if (aetherSlot >= 0 && !g.state.designs['el-aether']) {
      g.state.designs['el-aether'] = { id: 'el-aether', name: 'el-aether', doc: AETHER_DOC(), rev: 1, history: [], created: 0, updated: 0 }
      g.state.designOrder.push('el-aether')
    }
    if (aetherSlot >= 0 && g.hasResearch('r.arc') && g.state.designs['el-aether'].name !== 'el-aether4') {
      const a4 = AETHER_DOC4()
      if (new Decimal(rateOf(a4).r.aether ?? 0).gt(rateOf(g.state.designs['el-aether'].doc).r.aether ?? 0)) {
        g.saveDesign('el-aether', a4)
        g.state.designs['el-aether'].name = 'el-aether4'
      }
    }
    if (opts.expert && aetherSlot >= 0 && evalDue && fullEval) {
      let v = new Decimal(rateOf(g.state.designs['el-aether'].doc).r.aether ?? 0)
      for (const b of pool) if (b.needs.every(n => g.hasResearch(n)) && (b.tier ?? 1) <= g.state.ward) {
        const doc = docs.get(b.id)!, result = rateOf(doc)
        if (doc.shapes.some(s => !s.guide && !g.isUnlocked('prim', s.prim))) continue
        const r = result.r.aether ?? 0
        if (new Decimal(r).gt(v)) { v = new Decimal(r); g.saveDesign('el-aether', doc); g.state.designs['el-aether'].name = 'el-aether4' }
      }
    }
    for (let i = 0; i < slots; i++) {
      let did = i >= slots - aetherSlots ? 'el-aether' : designId
      // With two or more slots, slot 0 always carries the main mana line.
      const el = slots === 1 ? needEl[0] : i === 0 ? undefined : needEl[i - 1]
      if (did !== 'el-aether' && el && elDocs[el] && BUILDERS.find(b => b.id === elDocs[el])!.needs.every(n => g.hasResearch(n))) {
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
    opts.onConfigure?.(g)
    // Purchases
    if (opts.strategy) purchaseForGoals(g, opts.strategy)
    if (!opts.strategy) {
    for (const id of RESEARCH_ORDER) if (g.researchReady(id)) g.research(id)
    // Deepening: cheapest level first while it stays small next to the next main research.
    for (let n = 0; n < 12; n++) {
      const opts = DEEPEN.filter(id => g.researchReady(id)).map(id => ({ id, c: g.researchCost(id) }))
        .filter(x => g.canAfford(x.c)).sort((a, b) => a.c.insight.cmp(b.c.insight))
      const pick = opts[0]
      if (!pick) break
      if (nextR && pick.c.insight.gt(new Decimal(nextInsight).mul(.25).max(1)) && g.state.res.insight.sub(pick.c.insight).lt(nextInsight)) break
      g.research(pick.id)
    }
    // Drafting aids are conveniences: bought once insight is comfortably spare.
    for (const id of DRAFTING) if (g.researchReady(id) && g.state.res.insight.gte(new Decimal(R.research.must(id).cost.insight).mul(nextR ? 3 : 1))) g.research(id)
    if (opts.starFirst) for (const s of R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => g.starCost(a.id).cmp(g.starCost(b.id)))) g.lightStar(s.id)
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
    }
    // Finish real routing and allocation before comparing resets and chapter
    // gates. A temporary generator-only candidate is not the player's stable
    // blueprint, and cannot serve as a recovery reference.
    opts.onDecide?.(g)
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
    if (!opts.strategy) {
    const holdRun = opts.goalAware && (
      savingRun || upperReady && g.canAscend() && (opts.peakAscend || g.ascendGain().gte(g.state.prestige.crownCycle.mul(opts.ascendRatio ?? 0.5).min(opts.ascendCap ?? 30).max(g.state.life.ascensions ? 3 : opts.firstAscTarget ?? 3)))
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
    if (opts.strategy) {
      const next = R.research.all().filter(r => r.branch === 'system' || r.branch === 'form').filter(r => g.researchReady(r.id))
        .sort((a, b) => g.timeToAfford(g.researchCost(a.id)) - g.timeToAfford(g.researchCost(b.id)))[0]
      // The player Game owns funded-goal protection. A second fixed ETA window
      // here would again suppress growth throughout continuous short grades.
      const protect = opts.strategy.growthSearch && claimableAlbumReward(g)
      // The first charts can already make a reset worthwhile before a fixed interval.
      // Preserve a research purchasable by the next decision; otherwise fund the
      // concrete reachable star instead of imposing a three-minute reset floor.
      const earlyChart = opts.strategy.growthSearch && g.state.ward === 1 && g.canReforge() &&
        (!next || g.timeToAfford(g.researchCost(next.id)) > opts.strategy.decisionSeconds) &&
        R.stars.all().some(s => g.starReady(s.id) && g.starCurrency(s.id) === 'stardust' && g.reforgeGain().gte(g.starCost(s.id)))
      if (earlyChart) {
        if (!firstReforge.t) firstReforge.t = g.state.life.playTime
        log(`reforge chart +${g.reforgeGain().toString()}`); g.reforge(); current = ''
      } else if (!protect && !g.familiarEnabled('fam.unity') && g.canUnify() && policyReady('unity')) {
        const targets = g.prestigeTargets('unity')
        log(`unity +${g.unityGain().toString()}`); g.unify(); for (const target of targets) g.buyUpgrade(target); current = ''
      } else if (!protect && g.canAscend() && policyReady('ascend')) {
        const target = g.prestigeTarget('ascend')
        g.ascend(); if (target) g.buyUpgrade(target); current = ''
      } else if (!protect && !g.automationProtected('reforge') && g.canReforge() && g.state.run.time >= opts.strategy.reforgeSeconds) {
        const amount = R.prestige.must('ascend').amountForGain?.(g.state, g.stats, growthTarget(g, 'ascend'), g.crystallizationFactor())
        const ascendETA = amount && g.rate('mana').gt(0) ? amount.sub(g.state.run.manaTotal).div(g.rate('mana')).toNumber() : Infinity
        const forgeGain = g.reforgeGain().add(g.state.res.stardust).gte(g.upgradeCost('f.fire').mul(4))
        const chartGain = R.stars.all().some(s => g.starReady(s.id) && g.starCurrency(s.id) === 'stardust' && g.reforgeGain().add(g.state.res.stardust).gte(g.starCost(s.id)))
        const helps = g.state.ward < 2 ? chartGain : !g.canAscend() || forgeGain && ascendETA > opts.strategy.reforgeSeconds * 4
        if (helps) {
          if (!firstReforge.t) firstReforge.t = g.state.life.playTime
          log(`reforge +${g.reforgeGain().toString()}`); g.reforge(); current = ''
        }
      }
    }
    // Unity: as soon as it pays; later cycles when the gain is at least half of all seals so far.
    if (!opts.strategy) {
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
      let ready = gain.gte(g.state.prestige.crownCycle.mul(opts.ascendRatio ?? 0.5).min(opts.ascendCap ?? 30).max(g.state.life.ascensions ? 3 : opts.firstAscTarget ?? 3))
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
    }
    // Album: plan explicit assignments by scarcity, then submit through the player checks.
    if (albumOpen(g) && g.state.life.playTime - albumAt >= (opts.strategy ? 0 : 300)) {
      albumAt = g.state.life.playTime
      const rows: { did: string; P: number; shares: number[]; named: string[]; assignment?: number }[] = []
      for (const b of opts.strategy ? dynamic.filter(b => b.id.startsWith('GRAD-')) : [...builders, ...dynamic, ...searched]) {
        if (!b.needs.every(n => g.hasResearch(n)) || (b.tier ?? 1) > g.state.ward || !docs.has(b.id)) continue
        if (!cachedAnalysis && g.state.life.playTime - (unlockedAt.get(b.id) ?? g.state.life.playTime) < (b.delay ?? 0)) {
          if (!unlockedAt.has(b.id)) unlockedAt.set(b.id, g.state.life.playTime)
          continue
        }
        const key = `alb-${b.id}`, did = byName(key) || g.createDesign(key, docs.get(b.id)!)
        const a = g.analysisFor(did)
        if (!a) continue
        if (a.kind !== 'generator') continue
        rows.push({ did, P: designP(a), shares: GRADUATION_TASKS.map(t => albumMethodShare(a, t.rules)), named: a.named.map(n => n.id), assignment: b.id.startsWith('GRAD-') ? Number.parseInt(b.id.slice(5), 10) : undefined })
      }
      rows.sort((a, b) => b.P - a.P)
      const limit = Math.min(albumSlotsOpen(g), opts.stopAtEnding ? C6ALB.ending : C6ALB.slots)
      const fits = (row: typeof rows[number], slot: number) => {
        if (opts.strategy && row.assignment !== slot) return false
        const task = GRADUATION_TASKS[slot]
        const stage = albumNextStage(g, slot)
        return row.P >= albumThreshold(slot, stage) && (!task || (row.shares[slot] >= C6ALB.stageShares[stage - 1] &&
          (stage < 3 || !('named' in task) || row.named.includes(task.named))))
      }
      const slots = Array.from({ length: limit }, (_, i) => i).sort((a, b) =>
        Number(Boolean(albumSlot(g.state.album, a))) - Number(Boolean(albumSlot(g.state.album, b))) ||
        rows.filter(r => fits(r, a)).length - rows.filter(r => fits(r, b)).length || a - b)
      for (const slot of slots) {
        const old = albumSlot(g.state.album, slot)
        for (const row of rows) {
          if (!fits(row, slot) || (old && (old.stage ?? 3) === 3 && row.P <= old.P * 1.05)) continue
          const check = albumCheck(g, row.did, slot)
          if (!check?.geometryOk) continue
          // A qualified work may receive its free reviews while final materials
          // are still being supplied. Use the player's queue for the one-time bill.
          const stage = check.ok ? check.stage : Math.min(2, check.stage)
          if (!check.ok && check.stage === 3) g.enqueueGoal({ kind: 'album', id: row.did, slot, stage: 3 })
          if (enshrine(g, row.did, slot, stage)) {
            log(`album ${old ? '~' : '+'}${g.state.designs[row.did].name} slot=${slot + 1} stage=${g.state.album.find(e => e.slot === slot)!.stage} P=${row.P.toFixed(0)} n=${g.state.album.length}`)
            break
          }
        }
      }
      g.state.flags['sim.albumNeedResearch'] = graduationCount(g.state.album) < Math.min(albumSlotsOpen(g), C6ALB.ending) ? 1 : 0
    }
    // Stars cheapest first (each chart pays with its own currency).
    const stars = R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => g.starCost(a.id).cmp(g.starCost(b.id)))
    for (const s of stars) g.lightStar(s.id)
    configureFamiliars()
  }

  let nextDecision = t0 + every
  const milestones: Record<string, number> = {}
  const samples: string[] = []
  let nextSample = t0
  configureFamiliars()
  while (g.state.life.playTime + 1e-7 < maxT) {
    // Strategy controls, including familiar toggles, only change on the fixed
    // decision clock. Fine integration must not gain extra control opportunities.
    const step = Math.min(dt, nextDecision - g.state.life.playTime, maxT - g.state.life.playTime)
    g.tick(step)
    if (g.state.life.playTime + 1e-7 >= nextDecision) { decide(); nextDecision += every }
    opts.onTick?.(g)
    if (opts.stopAtEnding && g.state.flags['ending']) break
    if (opts.stopAtWard && g.state.ward >= opts.stopAtWard) break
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
