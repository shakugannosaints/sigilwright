import { defineResearch, defineRule } from '../../core/registry'
import { SECONDARY_ELEMENTS, TERNARY_ELEMENTS, type ElementId } from '../../core/sigil/types'
import { elementBases } from '../../core/elements'
import { paintCoefficient, PAINT_COEFFICIENTS, PAINT_LAWS, type PaintLaw } from '../../core/paint/types'
import { paintColorResearch, paintGrade, paintLawResearch } from '../../core/paint/progression'
import type { ResearchDef } from '../../core/economy/types'

// Fixed offline-calibrated bills. Live production rates never participate in quoting.
export const COATING_COSTS: Record<string, Record<string, string>[]> = {
  entry: [{ insight: '1e84' }],
  earth: [{ insight: '2.4e84' }], water: [{ insight: '2.4e84' }], wind: [{ insight: '2.4e84' }],
  aether: [{ insight: '3e84', aether: '1e55' }],
  secondary: [{ insight: '3e84' }], extended: [{ fireWind: '3e60', earthWater: '3e60' }],
  ternary: [{ fireEarthWater: '8e78', fireEarthWind: '8e78' }],
  reference: [{ insight: '3e84', aether: '1e55' }], weave: [{ insight: '3e84', aether: '1e55' }],
  domain: [{ insight: '3e84', aether: '1e55' }], symmetry: [{ fireWind: '3e60', earthWater: '3e60' }],
  link: [{ fireWind: '3e60', earthWater: '3e60' }], duality: [{ fireWind: '3e78', earthWater: '3e78' }],
  ampCapacity: [{ insight: '3e84', aether: '1e55' }], ampFollow: [{ insight: '3e84', aether: '1e55' }],
  capacity: [
    { insight: '3e84', aether: '1e55' }, { fireWind: '3e60', earthWater: '3e60' },
    { fireWind: '3e78', earthWater: '3e78' }, { fireEarthWater: '8e78', fireEarthWind: '8e78' },
    { fireEarthWater: '2e79', fireEarthWind: '2e79', fireWaterWind: '2e79', earthWaterWind: '2e79' },
  ],
  refine: [
    { insight: '2.4e84' }, { insight: '3.84e84', aether: '1.6e55' },
    { insight: '3e84', steam: '1e46' }, { insight: '4.8e84', aether: '1.6e55', magma: '1.6e46' },
    { insight: '3e84', fireWind: '3e60' }, { aether: '1.6e55', earthWater: '4.8e60' },
    { fireWind: '3e60', earthWater: '3e60' }, { fireWind: '4.8e60', earthWater: '4.8e60', aether: '1.6e55' },
    { fireEarthWater: '8e78' }, { fireEarthWind: '1.28e79' },
    { fireEarthWater: '1e79', fireEarthWind: '1e79', fireWaterWind: '1e79', earthWaterWind: '1e79' },
    { fireEarthWater: '1.6e79', fireEarthWind: '1.6e79', fireWaterWind: '1.6e79', earthWaterWind: '1.6e79', aether: '1.6e55' },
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
  ampCapacity: { chapter: 1, requires: ['r.coating.entry', 'r.amplifier'] },
  ampFollow: { chapter: 2, requires: ['r.coating.law.ampCapacity', 'r.dimension.spheres'] },
}
for (const [law, data] of Object.entries(COATING_LAW_STUDIES)) study('law.' + law, data.requires, data.chapter, 6 + PAINT_LAWS.indexOf(law as PaintLaw), law,
  { branch: 'boundary', unlocks: { rules: ['paint.' + law] } })
study('capacity', ['r.coating.entry'], 2, 15, 'capacity', { levels: 5, levelCap: s => paintGrade(s) - 1,
  costAt: level => COATING_COSTS.capacity[Math.min(4, level)], show: level => ({ cur: String([8,12,18,26,36,48][level]), next: String([8,12,18,26,36,48][Math.min(5,level+1)]) }) })
for (const [i, law] of PAINT_LAWS.entries()) {
  study('refine.' + law, [paintLawResearch(law)], law === 'core' ? 1 : COATING_LAW_STUDIES[law].chapter, i,
    'refine', { branch: 'deepen', levels: 12, gateRule: 'paint.' + law,
      levelCap: s => paintGrade(s) * 2, costAt: level => COATING_COSTS.refine[Math.min(11, level)],
      show: level => {
        const make = (n: number) => paintCoefficient({ version: 1, grade: 6, budget: 48, colors: [], laws: [], levels: { [law]: n } }, law)
        const display=(n:number)=>String(Number(make(n).toFixed(4)))
        return { cur: display(level), next: display(Math.min(12, level + 1)) }
      },
    })
  defineRule({ id: 'paint.' + law, phase: 'structure', order: 500 + i, tier: 6,
    nameKey: 'rule.paint.' + law, descKey: 'rule.paint.' + law + '.desc', hintKey: 'hint.paint.' + law,
    icon: 'inscription', discovery: 'research', research: paintLawResearch(law), evaluate: () => [],
    params: ctx => ({ v: ctx.paint ? paintCoefficient(ctx.paint, law) : PAINT_COEFFICIENTS[law][0] }),
  })
}
/** Public semantic names use existing elements, not ink inventory IDs. */
export const coatingElementName = (e: ElementId) => 'res.' + e
