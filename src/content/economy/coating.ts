import Decimal from 'break_eternity.js'
import { defineResearch, defineRule } from '../../core/registry'
import { SECONDARY_ELEMENTS, TERNARY_ELEMENTS, type ElementId } from '../../core/sigil/types'
import { elementBases } from '../../core/elements'
import { paintCoefficient, PAINT_LAWS, type PaintLaw } from '../../core/paint/types'
import { paintColorResearch, paintGrade, paintLawResearch } from '../../core/paint/progression'
import type { ResearchDef } from '../../core/economy/types'

// Fixed seeds. The campaign audit freezes calibrated bills in this table, never in a live-rate callback.
export const COATING_COSTS: Record<string, Record<string, string>[]> = {
  entry: [{ insight: '1e83' }],
  earth: [{ insight: '1.5e83' }], water: [{ insight: '1.5e83' }], wind: [{ insight: '1.5e83' }],
  aether: [{ insight: '1e83', aether: '5e54' }],
  secondary: [{ insight: '2e83' }], extended: [{ fireWind: '1e46', earthWater: '1e46' }],
  ternary: [{ fireEarthWater: '5e42', fireEarthWind: '5e42' }],
  reference: [{ insight: '2e83', aether: '5e54' }], weave: [{ insight: '2.5e83', aether: '7.5e54' }],
  domain: [{ insight: '2.5e83', aether: '7.5e54' }], symmetry: [{ fireWind: '2e46', earthWater: '2e46' }],
  link: [{ fireWind: '2e46', earthWater: '2e46' }], duality: [{ fireWind: '5e46', earthWater: '5e46' }],
  capacity: [
    { insight: '2.5e83', aether: '7.5e54' }, { fireWind: '2e46', earthWater: '2e46' },
    { fireWind: '2e46', earthWater: '2e46' }, { fireEarthWater: '1e43', fireEarthWind: '1e43' },
    { fireEarthWater: '1e43', fireEarthWind: '1e43', fireWaterWind: '1e43', earthWaterWind: '1e43' },
  ],
  refine: [
    { insight: '1e83' }, { insight: '1.6e83', aether: '5e54' },
    { insight: '2e83', steam: '1e46' }, { aether: '8e54', magma: '1.6e46' },
    { insight: '2e83', fireWind: '1e46' }, { aether: '8e54', earthWater: '1.6e46' },
    { fireWind: '2e46', earthWater: '2e46' }, { fireWind: '3.2e46', earthWater: '3.2e46', aether: '8e54' },
    { fireEarthWater: '1e43' }, { fireEarthWind: '1.6e43' },
    { fireEarthWater: '2e43', fireEarthWind: '2e43', fireWaterWind: '2e43', earthWaterWind: '2e43' },
    { fireEarthWater: '3.2e43', fireEarthWind: '3.2e43', fireWaterWind: '3.2e43', earthWaterWind: '3.2e43', aether: '1e55' },
  ],
}
const study = (key: string, requires: string[], chapter: number, row: number, bill: string,
  extra: Partial<ResearchDef> = {}) => defineResearch({
  id: key.startsWith('r.') ? key : 'r.coating.' + key, campaign: 'coating', chapter, tier: 6,
  branch: 'system', visibleAfter: 'ending', requiresFlag: 'ending', requires,
  nameKey: 'rs.coating.' + key.replace('r.coating.', ''), descKey: 'rs.coating.' + key.replace('r.coating.', '') + '.desc',
  icon: 'inscription', col: chapter - 1, row, cost: COATING_COSTS[bill][0], unlocks: {}, ...extra,
})
study('entry', [], 1, 0, 'entry', { unlocks: { tools: ['paint'], rules: ['paint.core'] } })
for (const [i, e] of (['earth', 'water', 'wind'] as const).entries()) study('color.' + e, ['r.coating.entry'], 1, i + 1, e)
study('color.aether', ['r.coating.entry', ...['earth', 'water', 'wind'].map(e => 'r.coating.color.' + e)], 1, 4, 'aether')
for (const [i, e] of [...SECONDARY_ELEMENTS, ...TERNARY_ELEMENTS].entries()) {
  const chapter = i >= 6 ? 5 : i >= 4 ? 3 : 2
  const main = chapter === 5 ? 'ternary' : chapter === 3 ? 'binary' : 'spheres'
  const requires = ['r.coating.entry', 'r.dimension.' + main, ...(elementBases(e) ?? []).map(paintColorResearch)]
  study('color.' + e, [...new Set(requires)], chapter, i >= 6 ? i - 6 : i >= 4 ? i - 4 : i,
    chapter === 5 ? 'ternary' : chapter === 3 ? 'extended' : 'secondary')
}
export const COATING_LAW_STUDIES: Record<Exclude<PaintLaw, 'core'>, { chapter: number; requires: string[] }> = {
  reference: { chapter: 1, requires: ['r.coating.entry', 'r.sub'] },
  weave: { chapter: 2, requires: ['r.coating.entry', 'r.dimension.spheres'] },
  domain: { chapter: 2, requires: ['r.coating.law.weave', 'r.dimension.binaryGeometry'] },
  symmetry: { chapter: 3, requires: ['r.coating.law.weave', 'r.dimension.binary'] },
  link: { chapter: 3, requires: ['r.coating.law.weave', 'r.dimension.link'] },
  duality: { chapter: 4, requires: ['r.coating.entry', 'r.dimension.duality'] },
}
for (const [law, data] of Object.entries(COATING_LAW_STUDIES)) study('law.' + law, data.requires, data.chapter, 6 + PAINT_LAWS.indexOf(law as PaintLaw), law,
  { branch: 'boundary', unlocks: { rules: ['paint.' + law] } })
study('capacity', ['r.coating.entry'], 2, 15, 'capacity', { levels: 5, levelCap: s => paintGrade(s) - 1,
  costAt: level => COATING_COSTS.capacity[Math.min(4, level)], show: level => ({ cur: String([8,12,18,26,36,48][level]), next: String([8,12,18,26,36,48][Math.min(5,level+1)]) }) })
for (const [i, law] of PAINT_LAWS.entries()) {
  study('refine.' + law, [paintLawResearch(law)], law === 'duality' ? 4 : law === 'link' || law === 'symmetry' ? 3 : 1, i,
    'refine', { branch: 'deepen', levels: 12, gateRule: 'paint.' + law,
      levelCap: s => paintGrade(s) * 2, costAt: level => COATING_COSTS.refine[Math.min(11, level)],
      show: level => {
        const make = (n: number) => paintCoefficient({ version: 1, grade: 6, budget: 48, colors: [], laws: [], levels: { [law]: n } }, law)
        return { cur: new Decimal(make(level)).toString(), next: new Decimal(make(Math.min(12, level + 1))).toString() }
      },
    })
  defineRule({ id: 'paint.' + law, phase: 'structure', order: 500 + i, tier: 6,
    nameKey: 'rule.paint.' + law, descKey: 'rule.paint.' + law + '.desc', hintKey: 'hint.paint.' + law,
    icon: 'inscription', discovery: 'research', research: paintLawResearch(law), evaluate: () => [],
    params: ctx => ({ v: ctx.paint ? paintCoefficient(ctx.paint, law) : 0 }),
  })
}
/** Public semantic names use existing elements, not ink inventory IDs. */
export const coatingElementName = (e: ElementId) => 'res.' + e
