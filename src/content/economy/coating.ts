import { R, defineResearch, defineRule } from '../../core/registry'
import Decimal from 'break_eternity.js'
import { SECONDARY_ELEMENTS, TERNARY_ELEMENTS, type ElementId } from '../../core/sigil/types'
import { elementBases } from '../../core/elements'
import { paintCoefficient, PAINT_COEFFICIENTS, PAINT_LAWS, type PaintLaw } from '../../core/paint/types'
import { paintColorResearch, paintGrade, paintLawResearch } from '../../core/paint/progression'
import type { ResearchDef } from '../../core/economy/types'

// Spatial and historical bills. Planar studies use PLANAR_COATING_COSTS below.
// Live production rates never participate in quoting.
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
/** Planar coloring is learned alongside the geometry it uses. Existing IDs and
 * levels are receipts: moving a study earlier never withdraws a paid right. */
const scaledBill=(research:string,factor:number)=>{
  const r=R.research.must(research)
  const base=r.costAt?.(0)??Object.fromEntries([...new Set([...Object.keys(r.cost),...Object.keys(r.costCurves??{})])]
    .map(e=>[e,r.costCurves?.[e]?.base??r.cost[e]]))
  return Object.fromEntries(Object.entries(base).map(([e,value])=>[e,new Decimal(value).mul(factor).toString()]))
}
export const PLANAR_COATING_COSTS:Record<string,Record<string,string>>={
  entry:scaledBill('r.square',.5),earth:scaledBill('r.square',.5),water:scaledBill('r.hex',.5),wind:scaledBill('r.segment',.5),
  aether:scaledBill('r.pent',.5),secondary:scaledBill('r.fusion',.5),
  fusionRegion:scaledBill('r.fusion',1),boundary:scaledBill('r.fusion',1.5),
  symmetry:scaledBill('r.sub',.5),reference:scaledBill('r.sub',1),
  ampCapacity:scaledBill('r.amplifier',2),ampFollow:scaledBill('r.ley2',.5),
}
const planarTiers:Record<string,number>={entry:1,'color.earth':1,'color.water':1,'color.wind':1,'color.aether':3,
  ...Object.fromEntries(['steam','magma','thunder','dust'].map(e=>['color.'+e,2])),
  'law.fusionRegion':2,'law.boundary':2,'law.symmetry':3,'law.reference':3,'law.ampCapacity':2,'law.ampFollow':5}
const planarPositions:Record<string,readonly[number,number]>={entry:[20,0],'color.earth':[20,1],'color.water':[20,2],'color.wind':[20,3],
  ...Object.fromEntries(['steam','magma','thunder','dust'].map((e,i)=>['color.'+e,[21,i]])),
  'law.fusionRegion':[21,4],'law.boundary':[21,5],'law.ampCapacity':[21,6],
  'color.aether':[22,0],'law.reference':[22,1],'law.symmetry':[22,2],'law.ampFollow':[24,0]}
const planarLaws=new Set<PaintLaw>(['core','coreRegion','fusionRegion','boundary','symmetry','reference','ampCapacity','ampFollow'])
export const PLANAR_COATING_REFINEMENT_COSTS=['r.square','r.fusion','r.sub','r.arc','r.ley','r.itri']
  .flatMap(id=>[scaledBill(id,2),scaledBill(id,4)])
const capacityCosts=['r.fusion','r.sub','r.arc','r.ley','r.itri'].map(id=>scaledBill(id,2))
const study = (key: string, requires: string[], chapter: number, row: number, bill: string,
  extra: Partial<ResearchDef> = {}) => defineResearch({
  id: key.startsWith('r.') ? key : 'r.coating.' + key,
  ...(planarTiers[key]?{tier:planarTiers[key]}:{campaign:'coating' as const,chapter,tier:6,visibleAfter:'ending',requiresFlag:'ending'}),
  branch: 'boundary', requires,
  nameKey: 'rs.coating.' + key.replace('r.coating.', ''), descKey: 'rs.coating.' + key.replace('r.coating.', '') + '.desc',
  icon: 'inscription', col: planarPositions[key]?.[0]??chapter-1, row:planarPositions[key]?.[1]??row,
  cost: planarTiers[key]?PLANAR_COATING_COSTS[bill]:COATING_COSTS[bill][0], unlocks: {}, ...extra,
})
study('entry', ['r.square'], 1, 0, 'entry', { unlocks: { tools: ['paint'], rules: ['paint.core','paint.coreRegion'] } })
for (const [i, e] of (['earth', 'water', 'wind'] as const).entries()) study('color.' + e, ['r.coating.entry', ['r.square','r.hex','r.segment'][i]], 1, i + 1, e)
study('color.aether', ['r.coating.entry','r.pent'], 3, 4, 'aether')
for (const [i, e] of [...SECONDARY_ELEMENTS, ...TERNARY_ELEMENTS].entries()) {
  const chapter = i >= 6 ? 5 : i >= 4 ? 3 : 2
  const main = chapter === 5 ? 'ternary' : chapter === 3 ? 'binary' : 'spheres'
  const requires = ['r.coating.entry', i<4?'r.fusion':'r.dimension.' + main, ...(elementBases(e) ?? []).map(paintColorResearch)]
  study('color.' + e, [...new Set(requires)], chapter, i >= 6 ? i - 6 : i >= 4 ? i - 4 : i,
    chapter === 5 ? 'ternary' : chapter === 3 ? 'extended' : 'secondary')
}
export const COATING_LAW_STUDIES: Record<Exclude<PaintLaw, 'core'|'coreRegion'>, { chapter: number; requires: string[] }> = {
  reference: { chapter: 1, requires: ['r.coating.entry', 'r.sub'] },
  weave: { chapter: 2, requires: ['r.coating.entry', 'r.dimension.spheres'] },
  domain: { chapter: 2, requires: ['r.coating.law.weave', 'r.dimension.binaryGeometry'] },
  symmetry: { chapter: 3, requires: ['r.coating.law.boundary', 'r.symcap2'] },
  link: { chapter: 3, requires: ['r.coating.law.weave', 'r.dimension.link'] },
  duality: { chapter: 4, requires: ['r.coating.entry', 'r.dimension.duality'] },
  ampCapacity: { chapter: 1, requires: ['r.coating.entry', 'r.amplifier'] },
  ampFollow: { chapter: 5, requires: ['r.coating.law.ampCapacity', 'r.ley2'] },
  fusionRegion: {chapter:2,requires:['r.coating.entry','r.fusion']},
  boundary: {chapter:2,requires:['r.coating.law.fusionRegion']},
}
for (const [law, data] of Object.entries(COATING_LAW_STUDIES)) study('law.' + law, data.requires, data.chapter, 6 + PAINT_LAWS.indexOf(law as PaintLaw), law,
  { branch: 'boundary', unlocks: { rules: ['paint.' + law] } })
study('capacity', ['r.coating.entry'], 2, 15, 'capacity', { campaign:undefined,chapter:undefined,tier:2,visibleAfter:undefined,requiresFlag:undefined,col:23,row:0,
  levels: 5, levelCap: s => Math.max(s.ward,paintGrade(s)) - 1,
  costAt: level => capacityCosts[Math.min(4, level)], show: level => ({ cur: String([8,12,18,26,36,48][level]), next: String([8,12,18,26,36,48][Math.min(5,level+1)]) }) })
for (const [i, law] of PAINT_LAWS.entries()) {
  const tier=law==='core'||law==='coreRegion'?1:planarTiers['law.'+law]
  study('refine.' + law, [paintLawResearch(law)], law === 'core'||law==='coreRegion' ? 1 : COATING_LAW_STUDIES[law].chapter, i,
    'refine', { branch: 'deepen', levels: 12, gateRule: 'paint.' + law,
      ...(planarLaws.has(law)?{campaign:undefined,chapter:undefined,tier,visibleAfter:undefined,requiresFlag:undefined,col:20+(tier??1)-1,row:[...planarLaws].indexOf(law)}:{}),
      levelCap: s => (planarLaws.has(law)?Math.max(s.ward,paintGrade(s)):paintGrade(s)) * 2,
      costAt: level => (planarLaws.has(law)?PLANAR_COATING_REFINEMENT_COSTS:COATING_COSTS.refine)[Math.min(11, level)],
      show: level => {
        const make = (n: number) => paintCoefficient({ version: 1, grade: 6, budget: 48, colors: [], laws: [], levels: { [law]: n } }, law)
        const display=(n:number)=>String(Number(make(n).toFixed(4)))
        return { cur: display(level), next: display(Math.min(12, level + 1)) }
      },
    })
  defineRule({ id: 'paint.' + law, phase: 'structure', order: 500 + i, tier: tier??6,
    nameKey: 'rule.paint.' + law, descKey: 'rule.paint.' + law + '.desc', hintKey: 'hint.paint.' + law,
    icon: 'inscription', discovery: 'research', research: paintLawResearch(law), evaluate: () => [],
    params: ctx => ({ v: ctx.paint ? paintCoefficient(ctx.paint, law) : PAINT_COEFFICIENTS[law][0] }),
  })
}
/** Public semantic names use existing elements, not ink inventory IDs. */
export const coatingElementName = (e: ElementId) => 'res.' + e
