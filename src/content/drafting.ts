import { defineResearch, defineSnapSet } from '../core/registry'
import { BAL } from './economy/balance'

// Angle-snap division sets. Angles are measured from 12 o'clock so every set contains
// the upright direction used by polygon and star vertices.
//
// Order: 45° is the base. Research adds the divisions that the owned sets cannot compose
// first — 6 (hexagonal), 5 (pentagonal), 7 (heptagonal) — then their refinements
// 12 (30°), 10 (36°), 16 (22.5°). 24 (15°) contains 45°, 30° and 60° alike and closes
// the sequence as the most convenient step.
defineSnapSet({ id: 'snap.45', divisions: 8, offset: 90, label: '45°', unlock: null })

const DIV: [id: string, divisions: number, label: string, requires: string[], col: number, row: number][] = [
  ['r.div6', 6, '60°', ['r.hex'], 0, 0],
  ['r.div12', 12, '30°', ['r.div6'], 1, 0],
  ['r.div5', 5, '72°', ['r.star'], 0, 1],
  ['r.div10', 10, '36°', ['r.div5'], 1, 1],
  ['r.div7', 7, '51.4°', ['r.star'], 0, 2],
  ['r.div16', 16, '22.5°', ['r.star'], 1, 2],
  ['r.div24', 24, '15°', ['r.div12', 'r.div16'], 2, 1],
]

for (const [id, divisions, label, requires, col, row] of DIV) {
  defineSnapSet({ id: `snap.${divisions}`, divisions, offset: 90, label, unlock: { research: id } })
  defineResearch({
    id, branch: 'drafting', nameKey: `rs.${id.slice(2)}`, descKey: 'rs.div.desc', icon: 'dial',
    cost: BAL.research[id], requires, unlocks: {}, col, row,
  })
}

// Fine drafting: a permanent, multi-level lowering of the precision floor.
export const PRECISION_STEPS = [0.12, 0.08, 0.05, 0.03]
const pct = (x: number) => `${Math.round(x * 100)}%`
defineResearch({
  id: 'r.precision', branch: 'drafting', nameKey: 'rs.precision', descKey: 'rs.precision.desc', icon: 'precision',
  cost: BAL.research['r.precision'], growth: 12, levels: PRECISION_STEPS.length - 1, requires: ['r.square'], unlocks: {}, col: 0, row: 3,
  modsAt: L => (L ? [{ stat: 'precision', op: 'mul', value: PRECISION_STEPS[L] / PRECISION_STEPS[0], source: 'r.precision' }] : []),
  show: L => ({ cur: pct(PRECISION_STEPS[L]), next: pct(PRECISION_STEPS[Math.min(L + 1, PRECISION_STEPS.length - 1)]) }),
})

/** Label of the snap step granted by a drafting research entry. */
export const divisionLabel = (researchId: string): string => DIV.find(d => d[0] === researchId)?.[2] ?? ''
