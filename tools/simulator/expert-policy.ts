/** Bounded legal strategy search. Uses purchased unlocks and the actual graph solver. */
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import type { Blueprint } from '../../src/core/graph/types'
import type { SimOpts } from './sim'
import { bestLayout } from './ley_layouts'
import { layeredHexagram, layeredPentad } from './extreme-designs'

function mixed(n: number, pent: boolean): SigilDoc {
  let d = emptyDoc()
  const rr = 0.72, r = Math.min(0.22, 0.8 * rr * Math.sin(Math.PI / n))
  for (let i = 0; i < n; i++) {
    const a = i * 2 * Math.PI / n, cx = rr * Math.cos(a), cy = rr * Math.sin(a)
    for (const [prim, rad, rot] of [['tri', r, a], ['tri', r, a + Math.PI / 3], ['square', r * 0.7, a], ['hex', r * 0.52, a]] as const)
      d = addShape(d, prim, { cx, cy, R: rad, rot }).doc
    d = addShape(d, 'circle', { cx, cy, r }).doc
    if (pent) {
      d = addShape(d, 'pent', { cx, cy, R: r, rot: a }).doc
      d = addShape(d, 'star', { cx, cy, R: r, rot: a, n: 5, k: 2 }).doc
      d = addShape(d, 'pent', { cx, cy, R: r / ((1 + Math.sqrt(5)) / 2), rot: a }).doc
    }
  }
  for (let i = 0; i < n; i++) d = addShape(d, 'segment', { x1: 0, y1: 0, x2: Math.cos(i * 2 * Math.PI / n), y2: Math.sin(i * 2 * Math.PI / n) }).doc
  return d
}

export const EXPERT_BUILDERS: NonNullable<SimOpts['builders']> = [6, 12].flatMap(n => [
  { id: `MIX${n}`, tier: 2, needs: ['r.square', 'r.hex', 'r.segment'], build: () => mixed(n, false) },
  { id: `PENT${n}`, tier: 3, needs: ['r.square', 'r.hex', 'r.segment', 'r.pent', 'r.star'], build: () => mixed(n, true) },
])

// A few ordinary concentric layers are attainable by a skilled player, too.
// Extreme search additionally varies rotations, copies, ratios and deeper prefixes.
for (const n of [2, 3, 4, 5]) EXPERT_BUILDERS.push(
  { id: `BASIC-H${n}`, tier: 2, needs: [], build: () => layeredHexagram(n) },
  { id: `BASIC-P${n}`, tier: 3, needs: ['r.pent', 'r.star'], build: () => layeredPentad(n) },
)

/** Curves optimized for real chambers, rather than decorative wrappers around imports. */
for (const n of [3, 6, 12]) for (const leads of [0, 12, 24]) EXPERT_BUILDERS.push({
  id: `CURVE-petals-${n}-${leads}`, tier: 4, needs: ['r.rose', ...(leads ? ['r.ray'] : [])], build: () => {
    let d = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: 0.98, n, rot: Math.PI / 2 }).doc
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + i * 2 * Math.PI / n, cx = 0.63 * Math.cos(a), cy = 0.63 * Math.sin(a)
      d = addShape(d, 'tri', { cx, cy, R: 0.055, rot: a }).doc
      d = addShape(d, 'circle', { cx, cy, r: 0.055 }).doc
    }
    for (let i = 0; i < leads; i++) d = addShape(d, 'ray', { x: 0, y: 0, a: i * 2 * Math.PI / leads }).doc
    return d
  },
})

function ampDoc(circles: number, leads: number) {
  let d = emptyDoc()
  for (let i = 0; i < circles; i++) d = addShape(d, 'circle', { cx: 0, cy: 0, r: circles === 1 ? 0.7 : 0.12 + 0.83 * i / (circles - 1) }).doc
  for (let i = 0; i < leads; i++) d = addShape(d, 'ray', { x: 0, y: 0, a: i * 2 * Math.PI / leads }).doc
  return d
}

export function expertPolicy({ bank = 0.1, amplifiers = true, mixedSupply = true, allocate = false }: { bank?: number; amplifiers?: boolean; mixedSupply?: boolean; allocate?: boolean } = {}) {
  let nextSearch = 0
  let amps: string[] = []
  let bestAmp = ''
  let lastTrial = -1e9
  return (g: Game) => {
    // The player disables the optional clock to control reforge timing.
    g.state.familiars['fam.clock'] = false
    const main = Object.values(g.state.designs).find(d => d.name === 'sim')
    if (!main || !g.hasResearch('r.splitter')) return
    if (g.hasResearch('r.ins') && !main.doc.ins) {
      const texts = ['ABC'.repeat(8), 'QRS'.repeat(8), 'ABCQRS'.repeat(4), 'XYZ'.repeat(8), 'ABCDEFGHIJKLMQRS'.repeat(2)]
      let best = main.doc, value = -1
      for (const text of texts) {
        const d = { ...main.doc, ins: { text } }, a = g.analyzeDoc(d)
        g.notice(a)
        const score = a.total
        if (score > value) { value = score; best = d }
      }
      g.saveDesign(main.id, best)
    }
    const base = g.state.blueprint
    const eligible = base.nodes.filter(n => n.type === 'sigil' && n.design === main.id)
    if (!eligible.length) return
    const mixedDoc = mixedSupply && eligible.length > 1 ? Object.values(g.state.designs).filter(d => d.name === 'audit candidate' && d.doc.shapes.some(s => s.prim === 'square') && d.doc.shapes.some(s => s.prim === 'hex') && d.doc.shapes.every(s => g.isUnlocked('prim', s.prim)))
      .sort((a, b) => g.designQuality(b.id) - g.designQuality(a.id))[0] : undefined
    if (amplifiers && g.hasResearch('r.ray') && g.hasResearch('r.amplifier') && !amps.length)
      amps = [1, 4, 8, 16, 32].flatMap(n => [0, 12, 24].map(leads => g.createDesign(`audit amp ${n}/${leads}`, ampDoc(n, leads))))

    const make = (amp: string): Blueprint => {
      const bp: Blueprint = { nodes: base.nodes.map(n => ({ ...n })), links: base.links.filter(l => !eligible.some(n => n.id === l.from)).map(l => ({ ...l })) }
      const cond = bp.nodes.find(n => n.type === 'condenser')!
      const altar = bp.nodes.find(n => n.type === 'altar')
      const node = (id: string, type: string, cfg?: Record<string, number>, design?: string) => { bp.nodes.push({ id, type, cfg, design, x: 0, y: 0 }); return id }
      const link = (from: string, fromPort: string, to: string, toPort = 'in') => bp.links.push({ id: `audit-${bp.links.length}`, from, fromPort, to, toPort })
      const bottleneck = g.state.ward >= 4 && !g.unityDesignOk()
        || g.state.ward >= 5 && !g.hasResearch('r.ley2')
        || g.state.ward >= 6 && (!g.hasResearch('r.itri') || Boolean(g.state.flags['sim.albumNeedResearch']))
      const insightShare = altar ? allocate && bottleneck ? 0.65 : 0.08 : 0
      const fork = node('audit-main', 'splitter', { n: 3, w1: 1 - bank - insightShare, w2: insightShare, w3: bank })
      link(fork, 'o1', cond.id)
      if (altar) link(fork, 'o2', altar.id)
      // Unconnected outputs are stored by the actual game solver.
      if (g.hasResearch('r.fusion') && bank > 0) {
        const f = node('audit-bank', 'splitter', { n: 3, w1: 1, w2: 1, w3: 2 })
        const f2 = node('audit-bank2', 'splitter', { n: 3 })
        link(fork, 'o3', f); link(f, 'o3', f2)
        for (let recipe = 0; recipe < 4; recipe++) {
          const id = node(`audit-fusion${recipe}`, 'fusion', { recipe })
          link(recipe === 1 ? f : f2, recipe === 1 ? 'o2' : `o${recipe === 0 ? 1 : recipe === 2 ? 2 : 3}`, id)
        }
      }
      let input = fork
      if (amp) {
        const last = eligible[eligible.length - 1]
        const an = bp.nodes.find(n => n.id === last.id)!
        an.design = amp
        input = an.id; link(an.id, 'out', fork)
      }
      for (const n of eligible.slice(0, eligible.length - (amp ? 1 : 0))) {
        const actual = bp.nodes.find(x => x.id === n.id)!
        if (mixedDoc && n.id === eligible[0].id) actual.design = mixedDoc.id
        const ports = R.nodes.must('sigil').ports(actual, g.nodeEnv(actual))
        for (const p of ports) link(n.id, p.id, input)
      }
      return bp
    }
    // Search a discrete choice by actual delivered rates, not by the amplifier multiplier alone.
    if (g.state.life.playTime >= nextSearch) {
      nextSearch = g.state.life.playTime + 600
      let value = g.state.res.mana.mul(0)
      bestAmp = ''
      for (const amp of ['', ...(eligible.length > 1 ? amps : [])]) {
        g.setBlueprint(make(amp))
        const p = g.produce
        const score = (p.mana ?? value).add(p.insight ?? 0)
        if (score.gt(value)) { value = score; bestAmp = amp }
      }
    }
    if (eligible.length < 2) bestAmp = ''
    const bp = make(bestAmp)
    g.setBlueprint(bp)
    if (g.leyOpen()) {
      const lay = bestLayout(Math.floor(g.stats.get('ley.lines')), bp.nodes.length)
      if (lay) g.setLey({ pos: Object.fromEntries(bp.nodes.map((n, i) => [n.id, lay.pts[i]])), lines: lay.lines })
    }
    if (g.state.ward >= 2 && g.state.life.playTime - lastTrial >= 1800) {
      lastTrial = g.state.life.playTime
      for (const t of R.trials.all()) if (g.trialOpen(t.id)) g.submitTrial(t.id, main.doc)
    }
  }
}
