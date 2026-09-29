/**
 * Single source of truth for economy numbers. Tuning passes edit this file only;
 * the simulator (tools/simulator) reports the resulting pacing into docs/BALANCE.md.
 */
export const BAL = {
  // Upgrades: cost = base × growth^level; `eff` is the per-level effect.
  up: {
    ink: { base: 15, growth: 1.9, eff: 0.5 }, // output ×(1 + eff·L)
    capacity: { base: 60, growth: 2.5, eff: 1, max: 24 },
    slots: { base: 200, growth: 14, max: 5 },
    condense: { base: 500, growth: 3.8, eff: 1.2 },
    insight: { base: 500, growth: 2.7, eff: 1.25 },
    ampT: { base: 5000, growth: 3, eff: 1.5 },
    precision: { base: 60, growth: 8, max: 3 },
    affinity: { base: 60, growth: 3.6, eff: 1.5 },
    junction: { base: 300, growth: 4, eff: 2, max: 5 },
  },
  // One-shot research: form (primitives), system, and drafting (angle-snap divisions).
  research: {
    'r.square': { insight: 80 },
    'r.splitter': { insight: 200 },
    'r.hex': { insight: 1000, earth: 400 },
    'r.amplifier': { insight: 2500 },
    'r.segment': { insight: 6000, water: 1000 },
    'r.ray': { insight: 20000, wind: 800 },
    'r.star': { insight: 40000, fire: 40000 },
    'r.symcap': { insight: 120000, water: 40000 },
    // Drafting: atomic divisions first (6 / 5 / 7), refinements next (12 / 10 / 16), 24 last.
    'r.div6': { insight: 500 },
    'r.div12': { insight: 12000 },
    'r.div5': { insight: 45000 },
    'r.div7': { insight: 60000 },
    'r.div10': { insight: 90000 },
    'r.div16': { insight: 150000 },
    'r.div24': { insight: 500000 },
  } as Record<string, Record<string, number>>,
  /**
   * Rules discovered by drawing start at a modest base tier; each deepening level adds `per`.
   * Deepening cost at level L (0-based) = cost × growth^L, in insight plus the listed element.
   */
  rules: {
    rotation: { base: 0.2, per: 0.03 },
    incircle: { base: 1.4, per: 0.15 },
    echo: { base: 0.3, per: 0.12 },
    vesica: { base: 1.6, per: 0.4 },
    starglow: { base: 0.1, per: 0.05 },
    junction: { base: 0.015, per: 0.005 },
    lead: { base: 0.04, per: 0.015 },
    anchor: { base: 0.9, per: -0.04 },
  },
  deepen: {
    rotation: { levels: 6, growth: 3.2, cost: { insight: 400, fire: 300 } },
    incircle: { levels: 6, growth: 3, cost: { insight: 120 } },
    echo: { levels: 6, growth: 3, cost: { insight: 300, fire: 200 } },
    vesica: { levels: 6, growth: 3.2, cost: { insight: 2500, water: 800 } },
    starglow: { levels: 6, growth: 3.2, cost: { insight: 30000, fire: 20000 } },
    junction: { levels: 6, growth: 3.2, cost: { insight: 6000, wind: 600 } },
    lead: { levels: 6, growth: 3.2, cost: { insight: 15000, wind: 1000 } },
    anchor: { levels: 6, growth: 3.2, cost: { insight: 4000, earth: 1500 } },
  } as Record<string, { levels: number; growth: number; cost: Record<string, number> }>,
  altar: { ratio: 0.15, perKind: 0.5 },
  altarUnlockMana: 40,
  reforge: { threshold: 1e6, div: 1e5 },
} as const
