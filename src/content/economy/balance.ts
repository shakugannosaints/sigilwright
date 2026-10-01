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
    affinity: { base: 60, growth: 3.6, growth2: 1.04, eff: 1.5 }, // growth2 (D-126): levels ∝ √log(income), no in-run runaway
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
    // Fine drafting: 3 levels, × growth per level (permanent precision floor 12% → 8% → 5% → 3%).
    'r.precision': { insight: 300, earth: 60 },
    // Ward tier II
    'r.fusion': { insight: 5e6 },
    'r.symcap2': { insight: 2e8, water: 1e8 },
    'r.junction2': { insight: 1e8, wind: 5e7 },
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
    // Chapter II (ward tier II)
    interstice: { base: 0.3, per: 0.06 },
    pent: { base: 0.05, per: 0.01 },
    harmony: { base: 0.3, per: 0.05 },
    pentad: { base: 2, per: 0.15 },
    nest: { base: 1.5, per: 0.1 },
    sub: { base: 1, per: 0.05 },
    chamber: { base: 1.5, per: 0.1 },
    chain: { base: 1.25, per: 0.05 },
    concord: { base: 0.08, per: 0.02 },
    confluence: { base: 0.5, per: 0.1 },
    // Chapter IV (ward tier IV)
    stream: { base: 1, per: 0.15 },
    width: { base: 3, per: 0.3 },
    petal: { base: 2, per: 0.15 },
    lock: { base: 0.4, per: 0.06 },
    growth: { base: 0.6, per: 0.1 },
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
    interstice: { levels: 8, growth: 4, cost: { insight: 2e7, fire: 1e7 } },
    pent: { levels: 8, growth: 5, cost: { insight: 1e12, aether: 50 } },
    harmony: { levels: 8, growth: 5, cost: { insight: 2e12, aether: 80 } },
    pentad: { levels: 8, growth: 5, cost: { insight: 3e12, aether: 120 } },
    nest: { levels: 8, growth: 5, cost: { insight: 5e12, aether: 200 } },
    sub: { levels: 8, growth: 5, cost: { insight: 8e12, aether: 300 } },
    chamber: { levels: 8, growth: 4, cost: { insight: 3e7, earth: 1e7 } },
    chain: { levels: 8, growth: 4, cost: { insight: 5e7, water: 1e7 } },
    stream: { levels: 8, growth: 3, cost: { insight: 1e60, aether: 2e4 } },
    width: { levels: 8, growth: 3, cost: { insight: 2e60, aether: 3e4 } },
    petal: { levels: 8, growth: 3, cost: { insight: 3e60, aether: 4e4 } },
    lock: { levels: 8, growth: 3, cost: { insight: 5e60, aether: 6e4 } },
    growth: { levels: 8, growth: 3, cost: { insight: 8e60, aether: 1e5 } },
    concord: { levels: 8, growth: 4.5, cost: { insight: 1e8, wind: 1e7 } },
    confluence: { levels: 8, growth: 4.5, cost: { insight: 8e7, steam: 1e5 } },
  } as Record<string, { levels: number; growth: number; cost: Record<string, number> }>,
  altar: { ratio: 0.15, perKind: 0.5 },
  altarUnlockMana: 40,
  reforge: { threshold: 1e6, div: 1e5 },
  /** Chapter II (ward tier II). */
  ch2: {
    condense: { steam: 4, magma: 3.5, thunder: 6, dust: 5 },
    /** Fusion node: fused units made per base unit consumed. */
    fusionRatio: 0.5,
    ward: { stars: 12, runMana: 1e8, designP: 5 },
    up: {
      ink2: { base: 1e9, growth: 6, eff: 1.2 },
      capacity2: { base: 5e9, growth: 10, max: 10 },
      fused: { base: 100, growth2: 1.04, growth: 2.6, eff: 1.25 },
    },
    /** Star forge: stardust upgrades kept through reforge. */
    forge: {
      fire: { base: 800, growth: 2, growth2: 1.02, eff: 4 },
      cap: { base: 30, growth: 3, max: 12 },
      k: { base: 60, growth: 4, eff: 0.02, max: 10 },
    },
    stars: [200, 600, 2e3, 6e3, 2e4, 6e4, 2e5, 1e6, 5e6, 2e7, 1e8, 1e9],
    /** 元灵 (element familiar) star: priced like the clock star. */
    elementStar: 6e3,
    crownStars: [3, 5, 8, 12, 18, 25, 35, 50, 70, 100],
    clockDrop: 0.95,
    trials: { light: 0.5, lines: 0.3, single: 1, ten: 2, circles: 1 },
    ascend: { threshold: 1e34, offset: 33, pow: 1.5 },
    /** Stardust gain × (1 + lifetime crown)^crownPow. */
    crownPow: 0.6,
  },
  ch3: {
    /** Ward tier III: first ascension, crown stars lit, and a strong generator. */
    ward: { ascensions: 1, crownStars: 3, designP: 40 },
    /** Sub-sigil load = child load × r² × subLoad (+ its own ring). */
    subLoad: 0.6,
    /** Sub-core yield = child P^subPow × r² × efficiency: nesting converges instead of compounding. */
    subPow: 0.7,
    /** Harmonic radius ratios between concentric cores; partners counted up to harmonyCap. */
    harmonyCap: 3,
    aether: {
      k: { base: 40, growth: 4, eff: 0.03, max: 10 },
      cap: { base: 100, growth: 5, max: 10 },
      depth: { base: 5000, growth: 60, max: 2 },
      eff: { base: 250, growth: 3.5, growth2: 1.05, eff: 1.25 },
    },
    stars: [1e16, 3e17, 1e19, 3e20, 1e22, 3e23, 1e25, 3e26, 1e28, 3e29, 1e31, 3e32],
    crownStars2: [150, 220, 320, 460, 650, 900, 1300, 1800],
    trials: { pentad: 1, nest: 20, pair: 5 },
  },
  ch4: {
    /** Ward tier IV: lifetime crowns and a nested generator of quality P. */
    ward: { crownTotal: 500, designP: 250 },
    /** Streamline loops: per-core bonus = (stream + smooth × G1 share) / cores in the loop. */
    streamSmooth: 1.5,
    /** Growth chains: consecutive circumradius ratio φ within this relative tolerance. */
    growthTol: 0.06,
    /** Full bloom: every petal of a rose holds one core → × (1 + bloom × petals). */
    bloom: 0.1,
    research: {
      arc: { insight: 1e57 },
      rose: { insight: 1e58, aether: 3e4 },
      cycloid: { insight: 1e59, aether: 6e4 },
      spiral: { insight: 1e60, aether: 1.2e5 },
    },
    stars: [3e31, 1e32, 3e32, 1e33, 3e33, 1e34, 3e34, 1e35, 3e35, 1e36, 3e36, 1e37],
    /** Unity (third reset): lifetime crowns ≥ crown, a curve generator with P ≥ designP. Seals = ⌊(crowns / crown)^pow⌋ × seal.mul. */
    unity: { crown: 1200, designP: 600, pow: 0.75 },
    /** From ward IV, ascension crowns × (1 + best curve generator P / crownCurveDiv). */
    crownCurveDiv: 400,
    /** «恒精» price in seals (visible from the second unity). */
    fineCost: 6,
    /** Production multiplier per lifetime seal: × (1 + sealMul × seals). */
    sealMul: 1,
  },
  /** Chapter V — ley map. */
  ch6: {
    /** Ward tier VI: rewrite levels owned, lifetime seals, and the Desargues ley configuration found. */
    ward: { rewrites: 12, sealTotal: 9000, leyFlag: 'desargues' },
    itriBase: 0.1,
    /** Concurrence: per triple point a triangle takes part in. */
    concur: 0.25,
    /** Shared axis: per opposed pair on one axis. */
    coaxis: 0.3,
    yantra: { points: 18 },
    /** Bindu: a sub-sigil inside ≥ enclose triangles × (1 + per × concurrence points). */
    bindu: { per: 0.05, enclose: 5 },
    research: { itri: { insight: 3e83 } },
    deepen: {
      concur: { levels: 12, growth: 2.5, per: 0.05, cost: { insight: 1e84 } },
      coaxis: { levels: 12, growth: 2.5, per: 0.05, cost: { insight: 2e84 } },
    },
    /** Album: twelve works, each P ≥ p0 (flat); each adds per × log10 P to output and seals. Ending: `ending` works incl. a Sri Yantra. */
    album: { slots: 12, p0: 10, pg: 1, per: 0.25, overlap: 1, ending: 7,
      /** Lifetime seals that open each slot (slot i opens at slotSeals[i]); the first three open with the ward. */
      slotSeals: [0, 0, 0, 20000, 45000, 100000, 160000, 240000, 350000, 500000, 700000, 1000000] },
  },
  ch5: {
    /** Ward tier V: lifetime seals and unities performed. */
    ward: { sealTotal: 10, unities: 4 },
    /** Ley point-to-line tolerance (unit disk). */
    tol: 0.02,
    /** Ley lines available at the start (stars and rewrites add more). */
    lines: 4,
    rules: { line: 0.4, cross: 1.5, ratio: 0.5, ratioTol: 0.02 },
    named: { quad: 1.3, grid: 1.6, pappus: 2, desargues: 2.5 },
    /** Unity seals × (1 + sealLey × log₂ mean generator ley multiplier). */
    sealLey: 0.5,
    research: {
      ley: { insight: 1e62 },
      ley2: { insight: 1e68 },
    },
    deepen: {
      line: { levels: 8, growth: 30, per: 0.05, cost: { insight: 1e65 } },
      cross: { levels: 8, growth: 30, per: 0.05, cost: { insight: 3e65 } },
      ratio: { levels: 8, growth: 30, per: 0.1, cost: { insight: 1e66 } },
    },
    stars: [1e38, 1e40, 1e42, 1e44, 1e46, 1e48, 1e50, 1e52, 1e54, 1e56, 1e58, 1e60],
    rewrites: { lines: 50, lens: 500 },
  },
  /**
   * R7 拾遗 rewards — constant-size only. floor: upgrade +now at once and every later run starts ≥ lv;
   * burst: minutes of current production; cut: fraction of the prestige layer's current payout;
   * startMana: mana held at the start of every run.
   */
  curio: {
    // Tier I
    twelve: { floor: { up: 'u.ink', lv: 2, now: 1 } },
    solar: { floor: { up: 'u.ink', lv: 4, now: 2 } },
    eight: { burst: { res: 'mana', min: 5 } },
    rings: { floor: { up: 'u.capacity', lv: 1, now: 1 } },
    trio: { floor: { up: 'u.aff.fire', lv: 2, now: 1 } },
    beads: { burst: { res: 'insight', min: 10 } },
    medial: { floor: { up: 'u.aff.earth', lv: 2, now: 1 } },
    squared: { floor: { up: 'u.aff.water', lv: 2, now: 1 } },
    cross: { startMana: 100 },
    sun: { floor: { up: 'u.aff.wind', lv: 2, now: 1 } },
    wheel: { burst: { res: 'insight', min: 20 } },
    hive: { floor: { up: 'u.capacity', lv: 2, now: 1 } },
    grid: { floor: { up: 'u.insight', lv: 2, now: 1 } },
    pentacle: { burst: { res: 'mana', min: 10 } },
    eye: { floor: { up: 'u.condense', lv: 1, now: 1 } },
    moon: { startMana: 400 },
    // Tier II
    web: { floor: { up: 'u.ink2', lv: 1, now: 1 } },
    cube: { floor: { up: 'u.junction', lv: 1, now: 1 } },
    seven: { burst: { res: 'mana', min: 20 } },
    eightfold: { floor: { up: 'u.ampT', lv: 2, now: 1 } },
    lotus: { cut: { layer: 'reforge', frac: 0.1 } },
    // Tier III
    ten: { burst: { res: 'aether', min: 30 } },
    pent5: { floor: { up: 'f.fire', lv: 2, now: 1 } },
    six: { cut: { layer: 'reforge', frac: 0.2 } },
    gemini: { floor: { up: 'u.capacity2', lv: 1, now: 1 } },
    // Tier IV
    taiji: { cut: { layer: 'ascend', frac: 0.1 } },
    astroid: { floor: { up: 'f.k', lv: 1, now: 1 } },
    deltoid: { burst: { res: 'aether', min: 60 } },
    triskele: { floor: { up: 'f.cap', lv: 1, now: 1 } },
    clover: { cut: { layer: 'reforge', frac: 0.3 } },
    // Tier V
    pentcusp: { floor: { up: 'a.k', lv: 1, now: 1 } },
    hexcusp: { cut: { layer: 'ascend', frac: 0.15 } },
    mandala: { cut: { layer: 'unity', frac: 0.1 } },
    ltrio: { cut: { layer: 'ascend', frac: 0.1 } },
    lhub: { cut: { layer: 'unity', frac: 0.1 } },
    // Tier VI
    hourglass: { cut: { layer: 'unity', frac: 0.15 } },
    rhomb: { cut: { layer: 'ascend', frac: 0.2 } },
    peak: { cut: { layer: 'unity', frac: 0.2 } },
  },
  // R11 ring inscription (铭环). House multiplier = 1 + a·s^p (s = weighted glyph count), × grammar,
  // capped per house. Slots and caps are permanent (research, then rule rewrites).
  inscription: {
    a: 0.08, p: 0.7, capRatio: 0.5,
    research: {
      'r.ins': { cost: { insight: 3e11, aether: 40 }, slots: 6, cap: 0.3 },
      'r.ins2': { cost: { insight: 1.5e12, aether: 150 }, slots: 6, cap: 0.2 },
      'r.ins3': { cost: { insight: 6e12, aether: 400 }, slots: 6, cap: 0.15 },
      'r.ins4': { cost: { insight: 3e57, aether: 25000 }, slots: 6, cap: 0.15 },
      'r.ins.layout': { cost: { insight: 1e11 } },
      'r.ins.free': { cost: { insight: 2e12, aether: 60 } },
    },
    rewrite: {
      slots: { cost: 2, add: 12 },
      cap: { cost: 1, growth: 2, max: 3, add: 0.4 },
      deep: { cost: 8, add: 1 },
    },
    grammar: { word: 1.5, period: 1.15, mirror: 1.15, close: 1.05 },
  },
} as const
