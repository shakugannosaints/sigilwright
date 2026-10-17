import { defineGlyph, defineHouse, defineResearch, defineRule, defineStat, defineUpgrade } from '../../core/registry'
import { SECONDARY_ELEMENTS, TERNARY_ELEMENTS, type RuleHit } from '../../core/sigil/types'
import type { GlyphMode, HouseDef, InscriptionInput } from '../../core/sigil/inscription'
import type { Modifier } from '../../core/stats/stats'
import { BAL } from '../economy/balance'

// R11 · Ring inscription (铭环). See docs/proposals/R11_inscription.md.
const B = BAL.inscription

defineStat({ id: 'ins.slots', base: 0, nameKey: 'stat.ins.slots' })
defineStat({ id: 'ins.cap', base: 1, nameKey: 'stat.ins.cap' })
defineStat({ id: 'ins.a', base: B.a })
defineStat({ id: 'ins.p', base: B.p })
defineStat({ id: 'ins.capRatio', base: B.capRatio })

// ── Houses and glyphs ─────────────────────────────────────────────────────
// Glyph art: a 12 × 12 box. Each house has an alchemical mark (rows 3–9); the mode marker sits
// outside it: 起 a small ring above, 承 a stem through the mark, 合 an underline.
const C = (cx: number, cy: number, r: number) => `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}`
const MARKER: Record<GlyphMode, string> = { 0: C(6, 1.25, 0.75), 1: 'M6 0.8V11.2', 2: 'M2.4 11.2H9.6' }
const UP = 'M6 3.2L9.4 9L2.6 9Z'
const DOWN = 'M2.6 3L9.4 3L6 8.8Z'

interface HouseSpec { id: string; mark: string; color: string; target: HouseDef['target']; art: string; latin: [string, string, string]; digits?: [number[], number[], number[]] }
const HOUSES: HouseSpec[] = [
  { id: 'fire', mark: '炎', color: '#E48B62', target: { kind: 'element', elements: ['fire'] }, art: UP, latin: ['A', 'B', 'C'], digits: [[1], [], []] },
  { id: 'water', mark: '潮', color: '#72A9E4', target: { kind: 'element', elements: ['water'] }, art: DOWN, latin: ['D', 'E', 'F'], digits: [[2], [], []] },
  { id: 'earth', mark: '磐', color: '#BCC27E', target: { kind: 'element', elements: ['earth'] }, art: `${DOWN}M2.6 5.2H9.4`, latin: ['G', 'H', 'IJ'], digits: [[3], [], []] },
  { id: 'wind', mark: '岚', color: '#9FD9C8', target: { kind: 'element', elements: ['wind'] }, art: `${UP}M2.6 6.8H9.4`, latin: ['K', 'L', 'M'], digits: [[4], [], []] },
  { id: 'fused', mark: '熔', color: '#E7A27C', target: { kind: 'element', elements: [...SECONDARY_ELEMENTS,...TERNARY_ELEMENTS] }, art: 'M6 2.8L9.2 6L6 9.2L2.8 6Z', latin: ['N', 'O', 'P'], digits: [[5], [], []] },
  { id: 'aether', mark: '玄', color: '#CFC6F2', target: { kind: 'element', elements: ['aether'] }, art: C(6, 6, 3), latin: ['Q', 'R', 'S'], digits: [[6], [0], []] },
  { id: 'amp', mark: '增', color: '#E8C47A', target: { kind: 'amp' }, art: 'M3 6.4L6 3.4L9 6.4M3 9.4L6 6.4L9 9.4', latin: ['T', 'UV', 'W'], digits: [[7], [], []] },
  { id: 'bal', mark: '衡', color: '#B9C4D6', target: { kind: 'capacity' }, art: `M3.7 6H8.3${C(2.7, 6, 1)}${C(9.3, 6, 1)}`, latin: ['X', 'Y', 'Z'], digits: [[8], [], [9]] },
]
HOUSES.forEach((h, i) => {
  defineHouse({ id: h.id, nameKey: `ins.house.${h.id}`, mark: h.mark, color: h.color, order: i, target: h.target })
  for (const mode of [0, 1, 2] as GlyphMode[]) {
    defineGlyph({ id: `g.${h.id}.${mode}`, house: h.id, mode, latin: h.latin[mode], digits: h.digits?.[mode], d: `${h.art}${MARKER[mode]}`, order: i * 3 + mode })
  }
})

// ── Grammar (ward tier IV; discovered by writing it) ──────────────────────
const T4 = 4
const G = B.grammar
const ids = (inp: InscriptionInput) => inp.glyphs.map(g => g.def.id)
const grammar = (id: string, order: number, icon: string, params: () => Record<string, number>, inscribe: (inp: InscriptionInput) => RuleHit[]) =>
  defineRule({
    id, phase: 'inscription', order, tier: T4, nameKey: `rule.${id}`, descKey: `rule.${id}.desc`, flavorKey: `flavor.rule.${id}`,
    icon, discovery: 'explore', hintKey: `hint.rule.${id}`, params, evaluate: () => [], inscribe,
  })

/** A word: one house, opening → middle… → closing (起 承… 合), at least three glyphs. */
export function isWord(inp: InscriptionInput, w: number[]): boolean {
  if (w.length < 3) return false
  const gs = w.map(i => inp.glyphs[i].def)
  return gs.every(g => g.house === gs[0].house) && gs[0].mode === 0 && gs[gs.length - 1].mode === 2 && gs.slice(1, -1).every(g => g.mode === 1)
}
grammar('ins.word', 1, 'ins', () => ({ w: G.word }), inp =>
  inp.words.filter(w => isWord(inp, w)).map(w => ({ insWeight: { idx: w, w: G.word }, highlight: [] })))

/** The text is one phrase (≥ 2 glyphs) written n times, n = the figure's rotational order. */
export function isPeriodic(inp: InscriptionInput): boolean {
  const n = inp.symmetry.n
  const L = inp.glyphs.length
  if (n < 2 || L < 2 * n || L % n !== 0) return false
  const q = L / n
  const s = ids(inp)
  return s.every((g, i) => g === s[i % q])
}
grammar('ins.period', 2, 'rotate', () => ({ v: G.period }), inp => (isPeriodic(inp) ? [{ mul: G.period, highlight: [] }] : []))

/** A mirror-symmetric figure carrying a palindrome (at least two distinct glyphs). */
export function isPalindrome(inp: InscriptionInput): boolean {
  if (!inp.symmetry.mirror) return false
  const s = ids(inp)
  return s.length >= 3 && new Set(s).size >= 2 && s.every((g, i) => g === s[s.length - 1 - i])
}
grammar('ins.mirror', 3, 'mirror', () => ({ v: G.mirror }), inp => (isPalindrome(inp) ? [{ mul: G.mirror, highlight: [] }] : []))

/** The ring closes: it opens and ends in the same house (起 … 合). */
export function isClosed(inp: InscriptionInput): boolean {
  const g = inp.glyphs
  if (g.length < 4) return false
  const a = g[0].def
  const z = g[g.length - 1].def
  return a.mode === 0 && z.mode === 2 && a.house === z.house
}
grammar('ins.close', 4, 'ring', () => ({ v: G.close }), inp => (isClosed(inp) ? [{ mul: G.close, highlight: [] }] : []))

// ── Research (permanent; ward tiers III–IV) ──────────────────────────────
const RS = B.research
const insMods = (id: keyof typeof RS, slots: number, cap: number): Modifier[] => [
  { stat: 'ins.slots', op: 'add', value: slots, source: id },
  { stat: 'ins.cap', op: 'add', value: cap, source: id },
]
const research = (id: 'r.ins' | 'r.ins2' | 'r.ins3' | 'r.ins4', requires: string[], tier: number, col: number) =>
  defineResearch({
    id, branch: 'system', nameKey: `rs.${id.slice(2)}`, descKey: `rs.${id.slice(2)}.desc`, flavorKey: id === 'r.ins' ? 'flavor.rs.ins' : undefined,
    icon: 'ins', cost: RS[id].cost, requires, unlocks: {}, tier, col, row: 3, mods: insMods(id, RS[id].slots, RS[id].cap),
  })
research('r.ins', [], 3, 4)
research('r.ins2', ['r.ins'], 3, 5)
research('r.ins3', ['r.ins2'], 3, 6)
research('r.ins4', ['r.ins3'], 4, 7)
defineResearch({
  id: 'r.ins.layout', branch: 'system', nameKey: 'rs.ins.layout', descKey: 'rs.ins.layout.desc', icon: 'ring',
  cost: RS['r.ins.layout'].cost, requires: ['r.ins'], unlocks: {}, tier: 3, col: 4, row: 4,
})
defineResearch({
  id: 'r.ins.free', branch: 'system', nameKey: 'rs.ins.free', descKey: 'rs.ins.free.desc', icon: 'dial',
  cost: RS['r.ins.free'].cost, requires: ['r.ins.layout'], unlocks: {}, tier: 3, col: 5, row: 4,
})

// ── Rule rewrites (seals; permanent) ─────────────────────────────────────
const W = B.rewrite
const rw = (id: string, cost: number, growth: number, max: number, order: number, visible: (s: { life: { unities: number }; ward: number }) => boolean,
  mods: (L: number) => Modifier[], show: (L: number) => { cur: string; next: string }) =>
  defineUpgrade({ id, nameKey: `up.${id}`, descKey: `up.${id}.desc`, icon: 'ins', group: 'rewrite', currency: 'seal', baseCost: cost, growth, max, order: 100 + order, visible, mods, show })
const afterUnity = (s: { life: { unities: number } }) => s.life.unities > 0
rw('rw.ins.slots', W.slots.cost, 1, 1, 20, afterUnity,
  L => (L ? [{ stat: 'ins.slots', op: 'add', value: W.slots.add, source: 'rw.ins.slots' }] : []),
  L => ({ cur: `+${W.slots.add * L}`, next: `+${W.slots.add}` }))
rw('rw.ins.cap', W.cap.cost, W.cap.growth, W.cap.max, 21, afterUnity,
  L => (L ? [{ stat: 'ins.cap', op: 'add', value: W.cap.add * L, source: 'rw.ins.cap' }] : []),
  L => ({ cur: `+${Number((W.cap.add * L).toFixed(2))}`, next: `+${Number((W.cap.add * (L + 1)).toFixed(2))}` }))
rw('rw.ins.deep', W.deep.cost, 1, 1, 22, s => s.life.unities > 0 && s.ward >= 6,
  L => (L ? [{ stat: 'ins.cap', op: 'add', value: W.deep.add, source: 'rw.ins.deep' }] : []),
  L => ({ cur: `+${W.deep.add * L}`, next: `+${W.deep.add}` }))
