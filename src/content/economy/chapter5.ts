import { R, defineResearch, defineStar, defineStat, defineUpgrade, defineWardTier } from '../../core/registry'
import type { WardRequirement } from '../../core/economy/types'
import type { Modifier } from '../../core/stats/stats'
import { BAL } from './balance'
import { FMT } from './research'

// Chapter V — ward tier V «Ley»: the ley map. Every blueprint node gets a place on a disk; straight
// ley lines through three or more nodes multiply generator output, and the mean multiplier of the
// network scales the seals of every unity. The map itself is kept through every reset.
const C5 = BAL.ch5
const T5 = 5

defineStat({ id: 'ley.lines', base: C5.lines, nameKey: 'stat.ley.lines' })
defineStat({ id: 'ley.tol', base: C5.tol })
defineStat({ id: 'seal.ley', base: C5.sealLey })
defineStat({ id: 'ley.lens', base: 0 })

// ── Ward tier V ─────────────────────────────────────────────────
defineWardTier({
  id: 'ward.5', tier: 5, nameKey: 'ward.5', descKey: 'ward.5.desc',
  cost: {},
  requirements: (g): WardRequirement[] => {
    const seals = g.state.life.sealTotal.toNumber()
    const u = R.upgrades.all().filter(u => u.group === 'rewrite').reduce((n,u) => n + (g.state.upgrades[u.id] ?? 0), 0)
    return [
      { key: 'ward.req.sealTotal', params: { n: C5.ward.sealTotal }, progress: Math.min(1, seals / C5.ward.sealTotal), ok: seals >= C5.ward.sealTotal },
      { key: 'ward.req.rewrites', params: { n: C5.ward.rewrites }, progress: Math.min(1, u / C5.ward.rewrites), ok: u >= C5.ward.rewrites },
    ]
  },
})

// ── Research (ward tier V) ──────────────────────────────────────
const RS = C5.research
defineResearch({
  id: 'r.ley', branch: 'system', nameKey: 'rs.ley', descKey: 'rs.ley.desc', flavorKey: 'flavor.rs.ley', icon: 'ley',
  cost: RS.ley, requires: [], unlocks: {}, tier: T5, col: 6, row: 2,
})
defineResearch({
  id: 'r.ley2', branch: 'system', nameKey: 'rs.ley2', descKey: 'rs.ley2.desc', icon: 'ley',
  cost: RS.ley2, requires: ['r.ley'], unlocks: {}, tier: T5, col: 7, row: 2,
  mods: [{ stat: 'ley.lines', op: 'add', value: 2, source: 'r.ley2' }],
})
const leyDeepen = (key: keyof typeof C5.deepen, base: number, fmt: (v: number) => string, col: number) => {
  const d = C5.deepen[key]
  const id = `r.d.ley.${key}`
  defineResearch({
    id, branch: 'deepen', nameKey: `rs.d.ley.${key}`, descKey: `rs.d.ley.${key}.desc`, icon: 'deepen',
    cost: d.cost, growth: d.growth, levels: d.levels, requires: ['r.ley'], unlocks: {},
    modsAt: L => (L > 0 ? [{ stat: `tune.ley.${key}`, op: 'add', value: d.per * L, source: id }] : []),
    show: L => ({ cur: fmt(base + d.per * L), next: fmt(base + d.per * Math.min(L + 1, d.levels)) }),
    col, row: 5, tier: T5,
  })
}
leyDeepen('line', C5.rules.line, FMT.pct, 0)
leyDeepen('cross', C5.rules.cross, FMT.mul, 1)
leyDeepen('ratio', C5.rules.ratio, FMT.pct, 2)

// ── Fifth constellation (stardust, ward tier V) ─────────────────
const S5 = C5.stars
const sm = (id: string, stat: string, op: Modifier['op'], value: number): Modifier => ({ stat, op, value, source: id })
const star = (id: string, cost: number, requires: string[], x: number, y: number, mods: Modifier[] = []) =>
  defineStar({ id, nameKey: `star.${id}`, descKey: `star.${id}.desc`, cost, requires, x, y, mods, sky: 'V' })
star('s5.line', S5[0], [], 500, 560, [sm('s5.line', 'tune.ley.line', 'add', 0.1)])
star('s5.lines', S5[1], ['s5.line'], 340, 470, [sm('s5.lines', 'ley.lines', 'add', 2)])
star('s5.cross', S5[2], ['s5.line'], 660, 470, [sm('s5.cross', 'tune.ley.cross', 'add', 0.1)])
star('s5.slot', S5[3], ['s5.lines'], 210, 360, [sm('s5.slot', 'slots', 'add', 1)])
star('s5.k', S5[4], ['s5.cross'], 790, 360, [sm('s5.k', 'k', 'add', 0.07)])
star('s5.ratio', S5[5], ['s5.lines', 's5.cross'], 500, 390, [sm('s5.ratio', 'tune.ley.ratio', 'add', 0.2)])
star('s5.lines2', S5[6], ['s5.slot'], 280, 220, [sm('s5.lines2', 'ley.lines', 'add', 2)])
star('s5.seal', S5[7], ['s5.ratio'], 500, 250, [sm('s5.seal', 'seal.ley', 'add', 0.25)])
star('s5.slot2', S5[8], ['s5.k'], 720, 220, [sm('s5.slot2', 'slots', 'add', 1)])
star('s5.dust', S5[9], ['s5.lines2', 's5.seal'], 390, 110, [sm('s5.dust', 'stardust.mul', 'mul', 6.25)])
star('s5.crown', S5[10], ['s5.seal', 's5.slot2'], 610, 110, [sm('s5.crown', 'crown.mul', 'mul', 2.5)])
star('s5.gate', S5[11], ['s5.dust', 's5.crown'], 500, 30, [sm('s5.gate', 'seal.mul', 'mul', 2.5)])

// ── Rewrites (seals; visible once the ley map is open) ──────────
const RW = C5.rewrites
const vis5 = (s: { ward: number }) => s.ward >= 5
defineUpgrade({
  id: 'rw.lines', nameKey: 'up.rw.lines', descKey: 'up.rw.lines.desc', icon: 'ley', group: 'rewrite', currency: 'seal',
  baseCost: RW.lines, growth: 20, max: 3, order: 110, visible: vis5,
  mods: L => (L ? [{ stat: 'ley.lines', op: 'add', value: 2 * L, source: 'rw.lines' }] : []),
  show: L => ({ cur: `+${2 * L}`, next: `+${2 * (L + 1)}` }),
})
defineUpgrade({
  id: 'rw.lens', nameKey: 'up.rw.lens', descKey: 'up.rw.lens.desc', icon: 'amplifier', group: 'rewrite', currency: 'seal',
  baseCost: RW.lens, growth: 1, max: 1, order: 111, visible: vis5,
  mods: L => (L ? [{ stat: 'ley.lens', op: 'add', value: 1, source: 'rw.lens' }] : []),
  show: L => ({ cur: L ? '✓' : '—', next: '✓' }),
})
