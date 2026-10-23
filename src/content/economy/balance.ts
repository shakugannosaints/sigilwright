import { LEY_GEOMETRY_TOL } from '../../core/ley/geometry'

/**
 * Economy coefficients and historical campaign tables. Current planar campaign
 * bills (including coloring) live in planar-prices.ts; coloring milestones in paint-balance.ts.
 * pricing.ts applies the current tables after the historical compatibility data.
 */
export const BAL = {
  // Optional atlas completion: insight quotes at the following chapter's
  // middle (curio) / late (major) research scale. VI uses post-graduation quotes.
  atlasPurchase: {
    insight: [
      { curio: '1e35', major: '1e55' },
      { curio: '1e94', major: '1e105' },
      { curio: '1e115', major: '1e122' },
      { curio: '1e137', major: '1e145' },
      { curio: '1e174', major: '1e203' },
      { curio: '1e206', major: '1e207' },
    ],
  },
  boundaryResearch: {
    // Fixed offline quotes from corrected whosyourdaddy (no retired grants).
    // Zero wallets, lawful resets and continuous paid investment: five stages
    // of about 120s, 600s total. Include only predecessors' effects, no ink-world
    // bonuses. Runtime pricing never reads a player's live income or wallet.
    scale: { insight: '1.82e205', aether: '9.63e59' },
    precision: { insight: '9.24e205', aether: '3.79e60' },
    feedback: { insight: '1.57e206', aether: '6.04e60' },
    recursion: { insight: '1.92e210', aether: '1.11e71' },
    anchor: { insight: '2.37e210', aether: '1.08e71' },
  },
  v11: {
    // Fixed repairs for prices left behind by the v8/v9 economy. These quotes
    // follow their actual method/workshop gates, not the player's live income.
    // Partial currency overrides preserve the other materials and, for finite
    // deepening, every existing level, effect and growth coefficient.
    researchCosts: {
      'r.div6': { insight: 1200 },
      'r.symcap2': { insight: '1e23', water: '1e17' },
      'r.junction2': { insight: '2e52', wind: '1e41' },
      'r.d.pent': { insight: '1e77' }, 'r.d.harmony': { insight: '2e77' },
      'r.d.pentad': { insight: '3e77' }, 'r.d.nest': { insight: '5e77' },
      'r.d.sub': { insight: '8e77' },
      'r.d.stream': { insight: '1e107' }, 'r.d.width': { insight: '2e107' },
      'r.d.petal': { insight: '4e116' }, 'r.d.lock': { insight: '5e116' },
      'r.d.growth': { insight: '8e116' },
      'r.d.ley.line': { insight: '1e132' }, 'r.d.ley.cross': { insight: '2e132' },
      'r.d.ley.ratio': { insight: '4e132' },
      'r.d.concur': { insight: '2e156' }, 'r.d.coaxis': { insight: '4e156' },
      'r.amp.eff.2': { aether: '8.6e18' }, 'r.amp.eff.3': { insight: '7.8e115' },
      'r.amp.eff.4': { insight: '2.85e135' }, 'r.amp.eff.5': { insight: '1.56e174' },
    } as Record<string, Record<string, number | string>>,
    starCosts: { 's2.aff': '3e6' } as Record<string, number | string>,
  },
  v9: {
    // The basic three-stage circuit keeps its full gain. Deeper stages retain
    // progressively less of the actual gain's logarithm, including throughput.
    amplifier: {
      fullDepth: 3, efficiency: .4,
      facilityStages: [10, 13, 15],
      tuning: [
        { grade: 1, tier: 2, efficiency: .50, cost: { crown: '3e17' }, requires: ['r.amp.4'] },
        { grade: 2, tier: 3, efficiency: .56, cost: { aether: '3.05e18' }, requires: ['r.sub.structure', 'r.amp.6'] },
        { grade: 3, tier: 4, efficiency: .60, cost: { insight: '2.35e115' }, requires: ['r.amp.8'] },
        { grade: 4, tier: 5, efficiency: .63, cost: { insight: '1.47e135' }, requires: ['r.amp.10'] },
        { grade: 5, tier: 6, efficiency: .67, cost: { insight: '3.91e173' }, requires: ['r.amp.14'] },
      ] as { grade: number; tier: number; efficiency: number; cost: Record<string, number | string>; requires: string[] }[],
    },
    // Offline quotes rounded to three significant digits, then verified using
    // untuned fresh campaigns. Live prices never read the player's income.
    researchCosts: {
      'r.sub.structure': { aether: '3.02e18' }, 'r.amp.6': { aether: '7.82e18' },
      'r.sub.bandwidth': { aether: '4.22e19' }, 'r.ins': { insight: '4.06e93' },
      'r.ins.layout': { insight: '1.72e94' }, 'r.sub.depth2': { aether: '3.99e21' },
      'r.ins2': { insight: '5.17e105' }, 'r.ins.free': { insight: '2.52e106' },
      'r.ins3': { insight: '3.41e106' }, 'r.symcap3': { insight: '5.04e106' },
      'r.arc': { insight: '8.74e106' }, 'r.sub.curve': { aether: '6.84e24' },
      'r.amp.7': { insight: '2e110' }, 'r.sub.follow': { insight: '6.35e114' },
      'r.sub.resonance': { insight: '2.42e115' }, 'r.amp.8': { insight: '7.09e115' },
      'r.sub.depth3': { aether: '1.59e30' }, 'r.ins4': { insight: '2.52e116' },
      'r.rose': { insight: '3.05e116' }, 'r.cycloid': { insight: '3.25e116' },
      'r.spiral': { insight: '3.47e116' }, 'r.sub.cycle': { insight: '4.92e116' },
      'r.ley': { insight: '6.95e131' }, 'r.amp.9': { insight: '4.83e132' },
      'r.ley2': { insight: '4.19e132' }, 'r.amp.10': { insight: '2.59e135' },
      'r.sub.inscription': { aether: '3.92e38' }, 'r.sub.flux': { insight: '1.22e137' },
      'r.amp.11': { aether: '2.91e41' }, 'r.sub.follow2': { insight: '1.07e140' },
      'r.sub.full': { aether: '8.99e41' }, 'r.amp.12': { aether: '1.57e42' },
      'r.sub.depth5': { aether: '2.74e42' }, 'r.itri': { insight: '1.04e156' },
      'r.amp.13': { insight: '6.01e157' }, 'r.sub.follow3': { insight: '2.19e174' },
      'r.amp.14': { insight: '1.42e174' }, 'r.amp.15': { aether: '3.54e61' },
      'r.sub.follow4': { insight: '8.69e203' }, 'r.amp.16': { insight: '8.16e203' },
    } as Record<string, Record<string, number | string>>,
    commissions: [
      { insight: '4.70e158' }, { aether: '1.90e54' }, { insight: '3.86e175' },
      { aether: '6.80e60' }, { insight: '6.20e189' }, { aether: '1.45e66' }, { insight: '2.72e204' },
    ] as Record<string, number | string>[],
  },
  v8: {
    // Fixed comparison baseline before changing amplifier mechanics. Economic
    // star rewards never feed back into geometric P, trials or work quality.
    workshopCosts: { 'r.crown.integration': { crown: '3e20' } } as Record<string, Record<string, number | string>>,
    crownStars: [10, '1e3', '2e3', '1e5', '1e6', '1e7', '1e9', '1e11', '1e14', '1e17'],
    crownStars2: ['1e22', '1e23', '3e23', '1e24', '1e25', '1e27', '1e28', '1e30'],
    starEconomy: {
      's4.cap': { 'aether.mul': 2 }, 's4.width': { 'aether.mul': 2 }, 's4.gate': { 'aether.mul': 2 },
      's4.lock': { 'insight.mul': 2 }, 's4.growth': { 'insight.mul': 2 },
      's5.lines': { 'aether.mul': 2 }, 's5.ratio': { 'aether.mul': 2 }, 's5.gate': { 'aether.mul': 2 },
      's5.cross': { 'insight.mul': 2 }, 's5.seal': { 'insight.mul': 2 },
    } as Record<string, Record<string, number>>,
    researchCosts: {
      // Entry tools cost this chapter's insight; the aether ladder is smoother.
      'r.pent': { insight: '5e76' }, 'r.sub': { insight: '3e77', aether: 20 },
      'r.amp.5': { crown: '3e21' }, 'r.sub.structure': { aether: '6e20' },
      'r.amp.6': { aether: '8e20' }, 'r.sub.bandwidth': { aether: '3e23' },
      'r.ins': { insight: '3e99' }, 'r.ins.layout': { insight: '6e99' },
      'r.sub.depth2': { aether: '8e26' }, 'r.ins2': { insight: '2e100' },
      'r.ins.free': { insight: '4e100' }, 'r.ins3': { insight: '1.5e101' }, 'r.symcap3': { insight: '2e101' },
      'r.sub.curve': { aether: '2e30' }, 'r.amp.7': { insight: '1.5e115' },
      'r.sub.follow': { insight: '1e120' }, 'r.sub.resonance': { insight: '3e121' },
      'r.amp.8': { insight: '4e121' }, 'r.ins4': { insight: '8e122' },
      'r.rose': { insight: '1.4e123' }, 'r.cycloid': { insight: '2.5e123' },
      'r.spiral': { insight: '4e123' }, 'r.sub.cycle': { insight: '6e123' },
      // These bills include the preceding chart's new economic rewards. They
      // are not a multiplier applied to a player's measured income.
      'r.ley': { insight: '2e141' }, 'r.ley2': { insight: '4e142' },
      'r.amp.9': { insight: '1.6e142' }, 'r.amp.10': { insight: '1.2e143' },
      'r.sub.inscription': { aether: '1.2e58' }, 'r.sub.flux': { insight: '6e147' },
      'r.amp.11': { aether: '1.6e61' }, 'r.sub.follow2': { insight: '1.4e150' },
      'r.sub.full': { aether: '2e65' }, 'r.amp.12': { aether: '3.5e65' },
      'r.sub.depth5': { aether: '2.4e69' },
      'r.itri': { insight: '1.8e170' }, 'r.amp.13': { insight: '1.4e171' },
      'r.sub.follow3': { insight: '1.6e188' }, 'r.amp.14': { insight: '5.8e188' },
      'r.amp.15': { aether: '4e95' }, 'r.sub.follow4': { insight: '2.6e219' },
      'r.amp.16': { insight: '2e220' },
    } as Record<string, Record<string, number | string>>,
    commissions: [
      { insight: '9e171' }, { aether: '1.3e85' }, { insight: '2.8e190' },
      { aether: '3.2e94' }, { insight: '5.1e205' }, { aether: '5.2e103' }, { insight: '2.7e222' },
    ] as Record<string, number | string>[],
  },
  v7: {
    // Permanent, single-purchase depth steps. Bills are fixed, never rate-scaled.
    chain: [
      { depth: 2, tier: 1, cost: { stardust: 200 }, requires: ['r.amplifier'], flag: 'milestone.reforge' },
      { depth: 3, tier: 2, cost: { stardust: '1e10' }, requires: ['r.fusion'], flag: '' },
      { depth: 4, tier: 2, cost: { crown: '1e9' }, requires: ['r.forge.expand'], flag: 'milestone.ascend' },
      { depth: 5, tier: 3, cost: { crown: '1e16' }, requires: ['r.sub'], flag: '' },
      { depth: 6, tier: 3, cost: { aether: '2.97e+21' }, requires: ['r.sub.structure'], flag: '' },
      { depth: 7, tier: 4, cost: { insight: '5.16003e+115' }, requires: ['r.sub.curve'], flag: '' },
      { depth: 8, tier: 4, cost: { insight: '1e122' }, requires: ['r.sub.resonance'], flag: '' },
      { depth: 9, tier: 5, cost: { insight: '5.52928e+141' }, requires: ['r.ley'], flag: '' },
      { depth: 10, tier: 5, cost: { insight: '4.06418e+142' }, requires: ['r.ley2'], flag: '' },
      { depth: 11, tier: 5, cost: { aether: '2.06e+60' }, requires: ['r.sub.flux'], flag: '' },
      { depth: 12, tier: 5, cost: { aether: '4.33e+64' }, requires: ['r.sub.full'], flag: '' },
      { depth: 13, tier: 6, cost: { insight: '3.494e+169' }, requires: ['r.itri'], flag: '' },
      { depth: 14, tier: 6, cost: { insight: '1.09e+188' }, requires: ['r.itri'], flag: 'ability.subWorks2' },
      { depth: 15, tier: 6, cost: { aether: '1.93524e+94' }, requires: ['r.itri'], flag: 'album.3.3' },
      { depth: 16, tier: 6, cost: { insight: '3.76371e+219' }, requires: ['r.itri'], flag: 'album.5.3' },
    ] as { depth: number; tier: number; cost: Record<string, number | string>; requires: string[]; flag: string }[],
    workshop: [
      { id: 'r.forge.expand', cost: { stardust: '1e13' }, requires: ['r.fusion'], flag: '' },
      { id: 'r.fusion.control', cost: { insight: '1e42' }, requires: ['r.fusion'], flag: '' },
      { id: 'r.matrix.composite', cost: { insight: '1e52' }, requires: ['r.forge.expand'], flag: 'ability.composite' },
      { id: 'r.crown.integration', cost: { crown: '1e22' }, requires: ['r.fusion.control', 'r.matrix.composite'], flag: 'milestone.ascend' },
    ] as { id: string; cost: Record<string, number | string>; requires: string[]; flag: string }[],
    workshopOutput: 16, workshopCapacity: 12,
    // First purchases follow the new chapter's settlement budget. Rebuilding
    // learned charts keeps the original lower-layer prices.
    sky2: [1e5, 1e6, 2e6, 1e7, 5e8, 2e9, 2e10, 1e11, 1e12, 1e13, 1e15, 3e16],
    sky3: ['1e57', '3e57', '1e58', '3e59', '1e60', '3e61', '1e64', '1e67', '3e70', '1e73', '1e76', '3e78'],
    // IV/V span their own real settlement growth, instead of being wholly
    // prepaid by the preceding chapter. Paid stars retain their rebuild prices.
    sky4: ['1e81', '3e81', '1e82', '3e82', '1e83', '3e83', '1e84', '1e85', '1e86', '1e100', '1e88', '1e89'],
    sky5: ['1e102', '3e102', '1e103', '3e103', '1e104', '3e104', '1e115', '1e106', '1e124', '1e108', '1e109', '1e110'],
    // Geometry rewards follow the tools that can use them; economic rewards
    // stay available early. Paid star history bypasses these new prerequisites.
    starResearch: { 's4.growth': ['r.spiral'], 's5.lines2': ['r.ley2'], 's5.slot2': ['r.sub.inscription'] } as Record<string, string[]>,
    // Fixed material bills. Candidate generation is offline; play never reprices them.
    researchCosts: {
      'r.pent': { insight: '5e10' }, 'r.sub': { insight: '2e11', aether: 20 },
      'r.sub.structure': { aether: '1.14954e+21' },
      'r.sub.bandwidth': { aether: '9.39e+23' },
      'r.ins': { insight: '9.20519e+99' },
      'r.ins.layout': { insight: '1.85672e+100' },
      'r.sub.depth2': { aether: '3.11e+27' },
      'r.ins2': { insight: '5.12309e+100' },
      'r.ins.free': { insight: '9.90112e+100' },
      'r.ins3': { insight: '3.65851e+101' },
      'r.symcap3': { insight: '5.8883e+101' },
      'r.arc': { insight: '2.70614e+114' },
      'r.sub.curve': { aether: '6.39756e+30' },
      // First-unity capabilities lead into an extra amplifier before the later
      // drawing tools, so that the new capacity helps fund the rest of IV.
      'r.sub.follow': { insight: '3e120' },
      'r.sub.resonance': { insight: '1e122' },
      'r.sub.depth3': { aether: '2e38' },
      'r.ins4': { insight: '2e123' },
      'r.rose': { insight: '3e123' },
      'r.cycloid': { insight: '4e123' },
      'r.spiral': { insight: '5e123' },
      'r.sub.cycle': { insight: '7e123' },
      'r.ley': { insight: '5.61916e+140' },
      'r.ley2': { insight: '1.3e+142' },
      'r.sub.inscription': { aether: '2.79852e+57' },
      'r.sub.flux': { insight: '1.69194e+147' },
      'r.sub.follow2': { insight: '3.51702e+149' },
      'r.sub.full': { aether: '2.48e+64' },
      'r.sub.depth5': { aether: '2.91e+68' },
      'r.itri': { insight: '4.36124e+168' },
      'r.sub.follow3': { insight: '3.06763e+187' },
      'r.sub.follow4': { insight: '4.87143e+218' },
    } as Record<string, Record<string, number | string>>,
    commissions: [
      { insight: '1.71653e+171' },
      { aether: '6.24451e+83' },
      { insight: '5.3888e+189' },
      { aether: '1.52546e+93' },
      { insight: '9.70403e+204' },
      { aether: '2.4596e+102' },
      { insight: '5.03003e+221' },
    ] as Record<string, number | string>[],
  },
  v6: {
    // Separate the transport law from the structures allowed to act on it.
    transfer: { entry: { reference: 100, power: 0 }, bandwidth: { reference: 300, power: .25 },
      curve: { reference: 1e5, power: .5 }, flux: { reference: 1e8, power: .75 } },
    // A small per-amplifier improvement compounds across the whole legal chain.
    follow: [.001, .0012, .00145, .0018],
    law: { base: { force: 1e22, crown: 2e22, aether: 1e22 }, growth: 1000, quadratic: .1 },
    rewriteScale: 1e20,
    subResearch: [
      { id: 'r.sub.structure', tier: 3, requires: ['r.sub'], flag: 'ability.subSource' },
      { id: 'r.sub.bandwidth', tier: 3, requires: ['r.sub.structure'], flag: 'ability.subSource' },
      { id: 'r.sub.depth2', tier: 3, requires: ['r.sub.bandwidth'], flag: 'ability.subSource' },
      { id: 'r.sub.curve', tier: 4, requires: ['r.sub.depth2', 'r.arc'], flag: 'ability.subCurve' },
      { id: 'r.sub.resonance', tier: 4, requires: ['r.sub.curve'], flag: 'milestone.unity' },
      { id: 'r.sub.depth3', tier: 4, requires: ['r.sub.resonance'], flag: 'ability.subCurve' },
      { id: 'r.sub.cycle', tier: 4, requires: ['r.sub.depth3'], flag: 'ability.subThree' },
      { id: 'r.sub.follow', tier: 4, requires: ['r.sub.curve'], flag: 'milestone.unity' },
      { id: 'r.sub.inscription', tier: 5, requires: ['r.sub.cycle', 'r.ley2'], flag: 'ability.subLens' },
      { id: 'r.sub.flux', tier: 5, requires: ['r.sub.inscription'], flag: 'ability.subLens' },
      { id: 'r.sub.follow2', tier: 5, requires: ['r.sub.flux', 'r.sub.follow'], flag: '' },
      { id: 'r.sub.full', tier: 5, requires: ['r.sub.flux'], flag: 'ability.subLens' },
      { id: 'r.sub.depth5', tier: 5, requires: ['r.sub.full'], flag: '' },
      { id: 'r.sub.follow3', tier: 6, requires: ['r.sub.follow2', 'r.itri'], flag: 'ability.subWorks2' },
      { id: 'r.sub.follow4', tier: 6, requires: ['r.sub.follow3'], flag: 'album.5.3' },
    ],
    lineCost: 1e27, lineGrowth: 10, lensCost: 2e27,
  },
  v5: {
    prestige: { dustDiv: 1e7, dustThreshold: 1e9, firstDustThreshold: 8e9, crownDiv: 1e6, sealDiv: 1e12 },
    subResearch: [
      { id: 'r.sub.bandwidth', tier: 3, requires: ['r.sub'], flag: 'ability.subSource' },
      { id: 'r.sub.depth2', tier: 3, requires: ['r.sub.bandwidth'], flag: 'ability.subSource' },
      { id: 'r.sub.curve', tier: 4, requires: ['r.sub.depth2', 'r.arc'], flag: 'ability.subCurve' },
      { id: 'r.sub.depth3', tier: 4, requires: ['r.sub.curve'], flag: 'ability.subCurve' },
      { id: 'r.sub.cycle', tier: 4, requires: ['r.sub.depth3'], flag: 'ability.subThree' },
      { id: 'r.sub.follow', tier: 4, requires: ['r.sub.curve'], flag: '' },
      { id: 'r.sub.flux', tier: 5, requires: ['r.sub.cycle', 'r.ley2'], flag: 'ability.subLens' },
      { id: 'r.sub.full', tier: 5, requires: ['r.sub.flux'], flag: 'ability.subLens' },
      { id: 'r.sub.depth5', tier: 5, requires: ['r.sub.full'], flag: '' },
    ],
    // Fixed first-pass material bills; the audit records actual ordinary and
    // extreme delivery separately. No runtime price depends on a player's rate.
    researchCosts: {
      "r.sub.bandwidth": {"aether":"1.33e29"},
      "r.ins": {"insight":"1.87e34"},
      "r.ins.layout": {"insight":"2.35e34"},
      "r.sub.depth2": {"aether":"2.73e29"},
      "r.ins2": {"insight":"2.35e36"},
      "r.ins.free": {"insight":"2.97e36"},
      "r.ins3": {"insight":"2.97e36"},
      "r.symcap3": {"insight":"3.56e36"},
      "r.arc": {"insight":"4.75e42"},
      "r.sub.curve": {"aether":"9.24e35"},
      "r.sub.depth3": {"aether":"8.27e40"},
      "r.ins4": {"insight":"1.2e71"},
      "r.rose": {"insight":"1.65e71"},
      "r.cycloid": {"insight":"1.91e71"},
      "r.spiral": {"insight":"2.22e71"},
      "r.sub.cycle": {"seal":"3.00","insight":"3.42e71"},
      "r.ley": {"insight":"8.01e85"},
      "r.ley2": {"insight":"1.26e86"},
      "r.sub.flux": {"insight":"9.45e89"},
      "r.sub.full": {"seal":"6.00","aether":"1.21e63"},
      "r.sub.depth5": {"aether":"2.62e64"},
      "r.itri": {"insight":"1.28e112"},
      "r.pent": {"insight":"5e10"},
      "r.sub": {"insight":"2e11","aether":20},
      "r.sub.follow": {"crown":"1e8"},
    } as Record<string, Record<string, number | string>>,
    commissions: [
      {"insight":"1.11e113"},
      {"aether":"2.69e77"},
      {"insight":"4.74e128"},
      {"aether":"1.31e83"},
      {"insight":"2.37e136"},
      {"aether":"1.42e88"},
      {"insight":"2.43e158"},
    ] as Record<string, number | string>[],
    lineCost: 1, lineGrowth: 2, lensCost: 4,
  },
  v4: {
    // Experimental fixed candidate. Move this research ID to test a later full-transfer unlock.
    fullTransferResearch: 'r.sub', amplifierFollow: .25,
    subResearch: [
      { id: 'r.sub.depth2', tier: 3, depth: 2, requires: ['r.sub'], insight: '3e47', aether: '2e12' },
      { id: 'r.sub.depth3', tier: 3, depth: 3, requires: ['r.sub.depth2'], insight: '1e51', aether: '2e15' },
      { id: 'r.sub.cycle', tier: 4, depth: 4, requires: ['r.sub.depth3', 'r.arc'], insight: '8e84', aether: '8e19' },
      { id: 'r.sub.depth5', tier: 4, depth: 5, requires: ['r.sub.cycle'], insight: '2e88', aether: '8e22' },
      { id: 'r.sub.depth6', tier: 5, depth: 6, requires: ['r.sub.depth5', 'r.ley'], insight: '4e141', aether: '8e26' },
    ],
    // Root-layer resources lose the retired direct research multipliers; these
    // fixed costs are candidates for dedicated pacing tests, never player-scaled.
    lineCost: 4, lineGrowth: 8, lensCost: 8, ward5Seals: 3, ward6Seals: 15,
    lawCosts: { 'u.law.force': 1, 'u.law.crown': 2, 'u.law.aether': 2 },
  },
  v3: {
    upgradeQuadratic: .005,
    // Tutorial engineering opens useful drawing room at short, visible intervals.
    courseDrawingRewards: [2, 6, 2, 2, 8],
    upgradeKnots: [],
    researchQuadratic: .002,
    projectPriceLog: [0, 0, 0, 0, 0, 0],
    // Fixed per-chapter price adjustments; candidate search changes this table only.
    courseLog: [-3, -1, 26.08, 54.08, 125.42],
    courseAetherLog: [0, 0, 20.35, 16.49, 20.71],
    courseSlope: [2.63, .104, .2, .2, .075],
    courseAetherSlope: [0, 0, .07, .08, .055],
    courseQuadratic: [0, .0002, .0002, .0002, .00005],
    albumLog: 249,
    albumAetherLog: 14.46,
    albumSlope: .285,
    albumAetherSlope: .1,
    albumQuadratic: .00005,
  },
  progression: {
    // Fixed campaign stages: entering a chapter also accelerates every mastered lower layer.
    output: [1, 1e3, 1e7, 1e12, 1e18, 1e25],
    aether: [1, 1, 1, 10, 100, 1e4],
    firstUnity: { output: 16, crown: 4 },
    // Previously learned crown levels rebuild cheaply; their next new level keeps its full price.
    crownRebuildGrowth: 1.2,
    investmentRebuildGrowth: 1.2,
    unityCrownBudgetShare: .25,
    crown: {
      force: { base: 1, growth: 4, effect: 4 },
      dust: { base: 2, growth: 4, effect: 2 },
      yield: { base: 4, growth: 4, effect: 2 },
    },
    law: {
      force: { base: 1, growth: 2.5, effect: 4 },
      crown: { base: 2, growth: 2.5, effect: 2 },
      aether: { base: 2, growth: 2.5, effect: 2 },
    },
    bands: { every: 8, factor: 4 },
    upgradeMilestone: { every: 10, effect: 2 },
    courses: [
      { chapter: 1, count: 4, steps: 1, stepGrowth: 1, base: 1e11, growth: 16, requires: 'r.amplifier' },
      { chapter: 2, count: 8, steps: 16, stepGrowth: Math.SQRT2, base: 1.6e42, growth: 256, requires: 'r.fusion' },
      { chapter: 3, count: 10, steps: 24, stepGrowth: 2 ** (1 / 8), base: 8.2842712474619e64, growth: 8, requires: 'r.sub' },
      { chapter: 4, count: 12, steps: 24, stepGrowth: 2 ** (1 / 8), base: 8.2842712474619e104, growth: 8, requires: 'r.arc' },
      { chapter: 5, count: 12, steps: 48, stepGrowth: 2 ** (1 / 48), base: 3.805206138381421e144, growth: 8, requires: 'r.ley' },
    ],
    courseOutput: 4,
    courseCapacity: 2,
    courseAether: { 3: { base: 1.4e11, growth: 2 }, 4: { base: 3.2e20, growth: 4 }, 5: { base: 1.95e31, growth: 5.5 } },
    courseSeal: 4,
  },
  // Upgrades: cost = base × growth^level; `eff` is the per-level effect.
  up: {
    ink: { base: 15, growth: 1.9, eff: 0.5 }, // output ×(1 + eff·L)
    capacity: { base: 60, growth: 2.5, eff: 1, max: 24 },
    slots: { base: 200, growth: 14, max: 5 },
    condense: { base: 500, growth: 3.8, eff: 1.12 },
    insight: { base: 500, growth: 2.7, eff: 1.12 },
    ampT: { base: 5000, growth: 3, eff: 1.5 },
    affinity: { base: 60, growth: 3.6, growth2: 1.08, eff: 1.3 }, // Independent element lane, with lower elasticity and quadratic price growth.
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
    anchor: { base: 0.9, per: -0.02 },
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
    anchor: { levels: 6, growth: 4.5, cost: { insight: 4000, earth: 1500 } },
    interstice: { levels: 8, growth: 4, cost: { insight: 2e7, fire: 1e7 } },
    pent: { levels: 8, growth: 5, cost: { insight: 1e12, aether: 50 } },
    harmony: { levels: 8, growth: 5, cost: { insight: 2e12, aether: 80 } },
    pentad: { levels: 8, growth: 5, cost: { insight: 3e12, aether: 120 } },
    nest: { levels: 8, growth: 5, cost: { insight: 5e12, aether: 200 } },
    sub: { levels: 8, growth: 5, cost: { insight: 8e12, aether: 300 } },
    chamber: { levels: 8, growth: 4, cost: { insight: 3e7, earth: 1e7 } },
    chain: { levels: 8, growth: 4, cost: { insight: 5e7, water: 1e7 } },
    stream: { levels: 8, growth: 3, cost: { insight: 1e17, aether: 2e4 } },
    width: { levels: 8, growth: 3, cost: { insight: 2e17, aether: 3e4 } },
    petal: { levels: 8, growth: 3, cost: { insight: 3e17, aether: 4e4 } },
    lock: { levels: 8, growth: 3, cost: { insight: 5e17, aether: 6e4 } },
    growth: { levels: 8, growth: 3, cost: { insight: 8e17, aether: 1e5 } },
    concord: { levels: 8, growth: 4.5, cost: { insight: 1e8, wind: 1e7 } },
    confluence: { levels: 8, growth: 4.5, cost: { insight: 8e7, steam: 1e5 } },
  } as Record<string, { levels: number; growth: number; cost: Record<string, number> }>,
  altar: { ratio: 0.15, perKind: 0.5 },
  altarUnlockMana: 40,
  condenseUnlockMana: 100,
  reforge: { threshold: 1e9, firstThreshold: 8e9, div: 1e7 },
  /** Chapter II (ward tier II). */
  ch2: {
    condense: { steam: 4, magma: 3.5, thunder: 6, dust: 5 },
    /** Fusion node: fused units made per base unit consumed. */
    fusionRatio: 0.5,
    ward: { stars: 12, runMana: 1e8, designP: 5 },
    up: {
      ink2: { base: 1e9, growth: 6, eff: 1.1 },
      capacity2: { base: 5e9, growth: 10, max: 10 },
      fused: { base: 100, growth2: 1.08, growth: 2.6, eff: 1.15 },
    },
    /** Star forge: stardust upgrades kept through reforge. */
    forge: {
      fire: { base: 800, growth: 2.4, growth2: 1.04, eff: 1.2 },
      cap: { base: 30, growth: 3, max: 12 },
      k: { base: 60, growth: 4, eff: 0.02, max: 10 },
    },
    stars: [100, 300, 800, 2e3, 5e3, 1.2e4, 2e4, 4e4, 6e4, 1e5, 2e5, 3e5],
    /** 元灵 (element familiar) star: priced like the clock star. */
    elementStar: 6e3,
    crownStars: [3, 5, 8, 12, 18, 25, 35, 50, 70, 100],
    clockDrop: 0.95,
    trials: { light: 0.5, lines: 0.3, single: 1, ten: 2, circles: 1 },
    ascend: { threshold: 1e19, pow: 0.25 },
    /** Stardust gain × (1 + crownLog × log₂(1 + lifetime crown)). */
    crownLog: 0.1,
    crownGain: 1.25,
  },
  ch3: {
    /** Ward tier III: first ascension, crown stars lit, and a strong generator. */
    ward: { ascensions: 1, crownStars: 3, designP: 10 },
    /** Fixed geometric quality load; production inherits settled child load by area instead. */
    subLoad: 0.75,
    /** Sub-core yield = compressed child quality × r² × final import efficiency: nesting converges instead of compounding. */
    subReference: 100,
    /** Harmonic radius ratios between concentric cores; partners counted up to harmonyCap. */
    harmonyCap: 3,
    aether: {
      k: { base: 40, growth: 4, eff: 0.03, max: 10 },
      cap: { base: 100, growth: 5, max: 10 },
      depth: { base: 5000, growth: 60, max: 2 },
      eff: { base: 250, growth: 4.5, growth2: 1.07, eff: 0.08, max: 12 },
    },
    stars: [1e26, 3e26, 1e27, 3e27, 1e28, 3e28, 1e29, 3e29, 1e30, 3e30, 1e31, 3e31],
    crownStars2: [150, 220, 320, 460, 650, 900, 1300, 1800],
    trials: { pentad: 1, nest: 20, pair: 5 },
  },
  ch4: {
    /** Ward tier IV: lifetime crowns and a nested generator of quality P. */
    ward: { crownTotal: 500, designP: 100 },
    /** Streamline loops: per-core bonus = (stream + smooth × G1 share) / cores in the loop. */
    streamSmooth: 1.5,
    /** Growth chains: consecutive circumradius ratio φ within this relative tolerance. */
    growthTol: 0.06,
    /** Full bloom: every petal of a rose holds one core → × (1 + bloom × petals). */
    bloom: 0.1,
    research: {
      arc: { insight: 1e79 },
      rose: { insight: 1e86, aether: 3e4 },
      cycloid: { insight: 1e91, aether: 6e4 },
      spiral: { insight: 1e97, aether: 1.2e5 },
    },
    stars: [1e48, 3e48, 1e49, 3e49, 1e50, 3e50, 1e51, 3e51, 1e52, 3e52, 1e53, 3e53],
    /** Unity: cycle crowns ≥ crown and curve contribution ≥ designP. Seals = floor((crowns / crown)^pow × seal.mul × ley factor). */
    unity: { crown: 1e12, designP: 1, pow: 0.75 },
    /** From ward IV, crowns × (1 + crownCurveBonus·Q/(Q + crownCurveDiv)). */
    crownCurveDiv: 5,
    crownCurveBonus: 1,
    rewriteSeal: 1.2,
    /** «恒精» price in seals (visible from the second unity). */
    fineCost: 6,
    /** Production multiplier: 1 + 0.15 × log₂(1 + sealMul × lifetime seals). */
    sealMul: 1,
  },
  /** Chapter V — ley map. */
  ch6: {
    /** Ward tier VI: rewrite levels owned, lifetime seals, and the Desargues ley configuration found. */
    ward: { rewrites: 12, sealTotal: 150, leyFlag: 'desargues' },
    itriBase: 0.1,
    /** Concurrence: per triple point a triangle takes part in. */
    concur: 0.25,
    /** Shared axis: per opposed pair on one axis. */
    coaxis: 0.3,
    yantra: { points: 18 },
    /** Bindu: a sub-sigil inside ≥ enclose triangles × (1 + per × concurrence points). */
    bindu: { per: 0.05, enclose: 5 },
    research: { itri: { insight: 1e162 } },
    deepen: {
      concur: { levels: 12, growth: 2.5, per: 0.05, cost: { insight: 5e21 } },
      coaxis: { levels: 12, growth: 2.5, per: 0.05, cost: { insight: 1e22 } },
    },
    /** Seven assigned graduation works, five free works. Each adds per × log10 P to output and seals. */
    album: { slots: 12, p0: 180, pg: 1.08, per: 0.1, ending: 7,
      methodShare: 0.15,
      stageRatios: [0.4, 0.7, 1],
      stageShares: [0.08, 0.12, 0.15],
      researchBase: 1e181, researchGrowth: 8,
      researchAether: 3.5e41, researchAetherGrowth: 84,
      researchLevels: 24, researchLevelGrowth: 2 ** (1 / 4), researchEffect: 8 ** (1 / 12), researchEffectSteps: 12,
      researchCapacity: 2, researchJunction: 1,
      stageOutput: 4, stageSeal: 4, stageAether: 2,
      graduationP: [200, 240, 180, 300, 180, 160, 300],
      /** Lifetime seals that open each slot (slot i opens at slotSeals[i]); the first three open with the ward. */
      slotSeals: [0, 0, 0, 40, 80, 120, 180, 260, 380, 540, 760, 1000] },
  },
  ch5: {
    /** Ward tier V: lifetime seals and rewrite levels. */
    ward: { sealTotal: 10, rewrites: 3 },
    /** Ley point-to-line tolerance (unit disk). */
    tol: LEY_GEOMETRY_TOL,
    /** Ley lines available at the start (stars and rewrites add more). */
    lines: 4,
    rules: { line: 0.4, cross: 1.5, ratio: 0.5, ratioTol: 0.08 },
    /** Evidence weights at earned line/ratio tuning 0.9/1.5 are 1.4/0.8. */
    supportScale: { line: 14 / 9, ratio: 8 / 15 },
    /** Free routing nodes cannot buy unbounded production: geometry rewards saturate. */
    supportCap: 3,
    named: { quad: 2.4279615658506373, grid: 12.343678823028288, pappus: 28.343864414177006, desargues: 91.37910973615122 },
    /** Unity seals × (1 + sealLey × log₂ mean generator ley multiplier). */
    sealLey: 0.25,
    research: {
      ley: { insight: 1e121 },
      ley2: { insight: 1e136 },
    },
    deepen: {
      line: { levels: 8, growth: 30, per: 0.05, cost: { insight: 5e18 } },
      cross: { levels: 8, growth: 30, per: 0.05, cost: { insight: 1e19 } },
      ratio: { levels: 8, growth: 30, per: 0.1, cost: { insight: 2e19 } },
    },
    stars: [1e75, 3e75, 1e76, 3e76, 1e77, 3e77, 1e78, 3e78, 1e79, 3e79, 1e80, 3e80],
    rewrites: { lines: 8, lens: 24 },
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
    a: 0.08, p: 0.7, capRatio: 0.25,
    research: {
      'r.ins': { cost: { insight: 3e11, aether: 40 }, slots: 6, cap: 0.3 },
      'r.ins2': { cost: { insight: 1.5e12, aether: 150 }, slots: 6, cap: 0.2 },
      'r.ins3': { cost: { insight: 6e12, aether: 400 }, slots: 6, cap: 0.15 },
      'r.ins4': { cost: { insight: 3e17, aether: 25000 }, slots: 6, cap: 0.15 },
      'r.ins.layout': { cost: { insight: 1e11 } },
      'r.ins.free': { cost: { insight: 2e12, aether: 60 } },
    },
    rewrite: {
      slots: { cost: 2, add: 12 },
      cap: { cost: 1, growth: 4, max: 3, add: 0.4 },
      deep: { cost: 8, add: 1 },
    },
    grammar: { word: 1.5, period: 1.15, mirror: 1.15, close: 1.05 },
  },
} as const
