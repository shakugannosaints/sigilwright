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
    echo: { base: 400, growth: 3.5, eff: 1.15, max: 5 },
    harmony: { base: 300, growth: 3.8, eff: 1.1, max: 5 },
    junction: { base: 300, growth: 4, eff: 2, max: 5 },
    anchor: { base: 600, growth: 4, eff: 0.94, max: 4 },
    starglow: { base: 3000, growth: 3.8, eff: 1.12, max: 5 },
    vesica: { base: 1500, growth: 4, eff: 1.1, max: 4 },
    // Drafting dial: each level adds one angle-snap division set (kept through reforge).
    dial: { base: 300, growth: 7.5, max: 6 },
  },
  research: {
    'r.square': { insight: 80 },
    'r.rotcopy': { insight: 150 },
    'r.concentric': { insight: 260 },
    'r.splitter': { insight: 200 },
    'r.hex': { insight: 1000, earth: 400 },
    'r.mirrorTool': { insight: 500 },
    'r.amplifier': { insight: 2500 },
    'r.orbit': { insight: 4000 },
    'r.segment': { insight: 6000, water: 1000 },
    'r.symbrush': { insight: 2000 },
    'r.vesica': { insight: 8000 },
    'r.anchor': { insight: 12000 },
    'r.ray': { insight: 20000, wind: 800 },
    'r.star': { insight: 40000, fire: 40000 },
    'r.junction': { insight: 25000 },
    'r.symcap': { insight: 120000, water: 40000 },
  } as Record<string, Record<string, number>>,
  altar: { ratio: 0.15, perKind: 0.5 },
  altarUnlockMana: 40,
  reforge: { threshold: 1e6, div: 1e5 },
} as const
