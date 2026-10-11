import { defineNodeType, defineResearch, defineResource, defineStat } from '../../core/registry'
import { inkColor } from '../../core/ink/pigment'
import { INK_IDS } from '../../core/ink/types'
import { INK_IDLE_RATE, solveInkDevice, solveInkSource } from '../../core/ink/production'
import Decimal from 'break_eternity.js'
import { curveCost } from '../../core/economy/cost'
import type { DecimalSource } from '../../core/math/format'

defineResource({ id: 'ink.raw', nameKey: 'res.ink.raw', glyph: '墨', color: '#D9D0E8', kind: 'currency', resetOn: 'never' })
for (const id of INK_IDS) defineResource({ id: `ink.${id}`, nameKey: `res.ink.${id}`, glyph: '墨', color: inkColor(id), kind: 'currency', resetOn: 'never' })
defineStat({ id: 'ink.raw.rate', base: INK_IDLE_RATE, nameKey: 'stat.ink.raw.rate' })
defineStat({ id: 'ink.raw.feed', base: 1, nameKey: 'rs.ink.extraction' })
defineStat({ id: 'ink.raw.diversity', base: 0, nameKey: 'rs.ink.extraction' })
defineStat({ id: 'ink.processing.mul', base: 1, nameKey: 'rs.ink.production' })
defineNodeType({ id: 'ink-source', nameKey: 'node.ink-source', descKey: 'node.ink-source.desc', icon: 'sub', usesSlot: false, unlock: 'ink.0',
  ports: () => [{ id: 'in', dir: 'in' }], solve: (_node, input, env) => solveInkSource(input, env) })
for (const [id, research] of [['ink-dyer', 'r.ink.foundation'], ['ink-mixer', 'r.ink.mixer']]) defineNodeType({
  id, nameKey: `node.${id}`, descKey: `node.${id}.desc`, icon: 'fusion', usesSlot: false, unlock: research,
  ports: () => [{ id: 'in', dir: 'in' }], solve: (_node, input) => solveInkDevice(input),
})
const BASIC_INKS = ['fire', 'earth', 'water', 'wind'] as const
interface StudyPrice {
  first: Record<string, DecimalSource>
  last?: Record<string, DecimalSource>
  ink?: { base: number; rotate?: boolean }
  /** Seals appear only after the recovery route can reach unity. */
  seals?: { from: number; first: string; last: string }
}
const study = (id: string, requires: string[], price: StudyPrice, col: number, row: number, levels = 1) => {
  // Each normal currency spans its own fixed logarithmic price range. Ink has
  // a separate integer budget; neither price ever reads the player's production.
  const curves = Object.fromEntries(Object.entries(price.first).map(([currency, base]) => [currency,
    { base, linear: price.last?.[currency] && levels > 1 ? new Decimal(price.last[currency]).div(base).log10().toNumber() / (levels - 1) : 0 }]))
  const costAt = (level: number): Record<string, DecimalSource> => {
    const cost: Record<string, DecimalSource> = Object.fromEntries(Object.entries(curves).map(([currency, curve]) => [currency, curveCost(curve, level)]))
    if (price.ink) cost[price.ink.rotate ? `ink.${BASIC_INKS[level % BASIC_INKS.length]}` : 'ink.raw'] = Math.ceil(price.ink.base * 1.3 ** level)
    if (price.seals && level >= price.seals.from) cost.seal = curveCost({ base: price.seals.first,
      linear: new Decimal(price.seals.last).div(price.seals.first).log10().toNumber() / (levels - 1 - price.seals.from) }, level - price.seals.from)
    return cost
  }
  defineResearch({
    id: `r.ink.${id}`, branch: 'ink', tier: 1, visibleAfter: 'ink.0', requiresFlag: 'ink.0', requires: requires.map(r => `r.ink.${r}`),
    nameKey: `rs.ink.${id}`, descKey: `rs.ink.${id}.desc`, icon: id === 'mixer' ? 'fusion' : 'inscription', cost: costAt(0), costCurves: curves, costAt, col, row, levels,
    unlocks: id === 'foundation' ? { nodes: ['ink-dyer'], tools: ['pigment'] } : id === 'mixer' ? { nodes: ['ink-mixer'] }
      : id === 'processing' ? { rules: ['enclosure', 'annulus', 'shared', 'tangent', 'rotation', 'opposition'].map(k => `st.region.${k}`) } : {},
    ...(id === 'extraction' ? { modsAt: (level: number) => [
      { stat: 'ink.raw.feed', op: 'mul' as const, value: 1 + .25 * level, source: 'r.ink.extraction' },
      { stat: 'ink.raw.diversity', op: 'add' as const, value: .01 * level, source: 'r.ink.extraction' },
    ] } : id === 'production' ? { modsAt: (level: number) => [
      { stat: 'ink.processing.mul', op: 'mul' as const, value: 1 + .25 * level, source: 'r.ink.production' },
    ] } : {}),
  })
}
study('foundation', [], { first: { mana: 10000, insight: 500 } }, 0, 1)
study('processing', ['fire'], { first: { mana: '1e40', insight: '1e43', 'ink.raw': 5 } }, 1, 5)
study('domains', ['processing', 'water'], { first: { mana: '1e65', insight: '1e68', 'ink.raw': 10, 'ink.fire': 5, 'ink.water': 5 } }, 2, 5)
study('coordination', ['domains', 'mixer'], { first: { mana: '1e100', insight: '1e103', 'ink.raw': 20, 'ink.steam': 5, 'ink.magma': 5 } }, 3, 5)
study('contour', ['processing', 'water'], { first: { mana:'1e55', insight:'1e58', 'ink.raw':8, 'ink.fire':4, 'ink.water':4 } }, 2, 6)
study('closed', ['contour', 'coordination'], { first: { mana:'1e110', insight:'1e113', 'ink.raw':20, 'ink.earth':10 } }, 4, 6)
study('junctions', ['closed'], { first: { mana:'1e145', insight:'1e148', 'ink.raw':30, 'ink.water':15, 'ink.wind':15 } }, 5, 6)
study('envelope', ['coordination', 'closed'], { first: { mana:'1e130', insight:'1e133', 'ink.raw':25, 'ink.steam':10 } }, 4, 5)
study('hierarchy', ['envelope', 'junctions'], { first: { mana:'1e180', insight:'1e183', 'ink.raw':40, 'ink.steam':20, 'ink.magma':20 } }, 5, 5)
study('arrays', ['hierarchy'], { first: { mana:'1e210', insight:'1e213', 'ink.raw':50, 'ink.thunder':25, 'ink.dust':25 } }, 6, 6)
study('correspondence', ['hierarchy', 'similar'], { first: { mana:'1e245', insight:'1e248', 'ink.raw':60, 'ink.steam':30, 'ink.magma':30 } }, 6, 5)
// Spatial construction consumes the same real pigment economy. Each step
// builds on proved geometry; phase research remains a separate investment.
study('rooms', ['domains', 'contour'], { first: { mana:'1e80', insight:'1e83', 'ink.raw':15, 'ink.fire':8, 'ink.water':8 } }, 3, 7)
study('weaving', ['rooms', 'coordination', 'closed'], { first: { mana:'1e140', insight:'1e143', 'ink.raw':30, 'ink.wind':20, 'ink.steam':20 } }, 4, 7)
study('holeCorrespondence', ['weaving', 'hierarchy'], { first: { mana:'1e210', insight:'1e213', 'ink.raw':45, 'ink.steam':25, 'ink.magma':25 } }, 5, 7)
study('multicentre', ['holeCorrespondence', 'arrays'], { first: { mana:'1e275', insight:'1e278', 'ink.raw':75, 'ink.steam':35, 'ink.magma':35, 'ink.thunder':35, 'ink.dust':35 } }, 6, 7)
for (const [i, id] of BASIC_INKS.entries()) study(id, ['foundation'], { first: { mana: 2e5 * (i + 1), [id]: 5000 } }, 1, i)
study('extraction', ['foundation'], {
  first: { mana: '1e18', insight: '1e21' }, last: { mana: '3e301', insight: '3e304' }, ink: { base: 5 },
  seals: { from: 8, first: '1e24', last: '1.25e140' },
}, 2, 4, 16)
study('efficiency', ['foundation'], {
  first: { mana: '1e24', earth: '1e18', stardust: '1e10' }, last: { mana: '3e301', earth: '4e274', stardust: '1.75e402' }, ink: { base: 5 },
}, 2, 0, 12)
study('power', [...BASIC_INKS], {
  first: { mana: '1e24', fire: '1e18', earth: '1e17', water: '1e17', wind: '1e16' },
  last: { mana: '3e302', fire: '3e276', earth: '4e274', water: '4e274', wind: '3e274' }, ink: { base: 2, rotate: true },
}, 2, 1, 16)
study('production', [...BASIC_INKS], {
  first: { mana: '1e30', insight: '1e33', stardust: '1e14' }, last: { mana: '3e301', insight: '3e304', stardust: '1.75e401' }, ink: { base: 5, rotate: true },
}, 2, 3, 12)
study('mixer', [...BASIC_INKS], { first: { mana: '1e80', steam: '1e65', magma: '1e65', thunder: '1e64', dust: '1e64',
  'ink.fire': 10, 'ink.earth': 10, 'ink.water': 10, 'ink.wind': 10 } }, 3, 2)
// Eight-color, ten-stage reference at 300 pigment/full power: ordinary income
// gains up to ×3.64, aether ×5.44. Reset currencies grow by roots of mana.
study('similar', ['mixer'], { first: { mana: '1.5e230', aether: '2e75', stardust: '1.25e260', 'ink.steam': 20, 'ink.magma': 20 } }, 4, 1)
study('opposite', ['similar'], { first: { mana: '3e300', aether: '6e104', crown: '1.32e195', 'ink.thunder': 40, 'ink.dust': 40 } }, 5, 1)
