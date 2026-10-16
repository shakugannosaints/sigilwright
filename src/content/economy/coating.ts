import { R, defineResearch, defineRule, defineStar } from '../../core/registry'
import Decimal from 'break_eternity.js'
import { SECONDARY_ELEMENTS, TERNARY_ELEMENTS, type ElementId } from '../../core/sigil/types'
import { elementBases } from '../../core/elements'
import { paintCoefficient, PAINT_COEFFICIENTS, PAINT_LAWS, type PaintLaw } from '../../core/paint/types'
import { paintColorResearch, paintGrade, paintLawResearch, planarPaintGrade, PLANAR_PAINT_STAGES } from '../../core/paint/progression'
import type { ResearchDef } from '../../core/economy/types'
import { PAINT_STARS } from '../../core/paint/stars'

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
/** Historical bills and records remain readable; new purchases use PAINT_STARS. */
const scaledBill=(research:string,factor:number)=>{
  const r=R.research.must(research)
  const base=r.costAt?.(0)??Object.fromEntries([...new Set([...Object.keys(r.cost),...Object.keys(r.costCurves??{})])]
    .map(e=>[e,r.costCurves?.[e]?.base??r.cost[e]]))
  return Object.fromEntries(Object.entries(base).map(([e,value])=>[e,new Decimal(value).mul(factor).toString()]))
}
export const PLANAR_COATING_COSTS:Record<string,Record<string,string>>={
  entry:scaledBill('r.spiral',.5),earth:scaledBill('r.spiral',.1),water:scaledBill('r.spiral',.1),wind:scaledBill('r.spiral',.1),
  aether:scaledBill('r.spiral',.1),secondary:scaledBill('r.ley',.25),
  fusionRegion:scaledBill('r.ley',.5),boundary:scaledBill('r.ley2',.5),
  symmetry:scaledBill('r.sub.follow3',.5),reference:scaledBill('r.sub.full',.5),
  ampCapacity:scaledBill('r.sub.full',.5),ampFollow:scaledBill('r.sub.follow4',.5),
}
const planarTiers:Record<string,number>={entry:4,'color.earth':4,'color.water':4,'color.wind':4,'color.aether':4,
  ...Object.fromEntries(['steam','magma','thunder','dust'].map(e=>['color.'+e,5])),
  'law.fusionRegion':5,'law.boundary':5,'law.symmetry':6,'law.reference':5,'law.ampCapacity':5,'law.ampFollow':6}
const planarVisibility:Record<string,string>={entry:'r.sub.curve',
  ...Object.fromEntries(['earth','water','wind','aether'].map(e=>['color.'+e,'r.coating.entry'])),
  ...Object.fromEntries(['steam','magma','thunder','dust'].map(e=>['color.'+e,'r.ley'])),
  'law.fusionRegion':'r.ley','law.boundary':'r.ley2','law.reference':'r.sub.full','law.ampCapacity':'r.sub.full',
  'law.symmetry':'r.sub.follow3','law.ampFollow':'r.sub.follow4'}
const planarPositions:Record<string,readonly[number,number]>={entry:[20,0],'color.earth':[20,1],'color.water':[20,2],'color.wind':[20,3],
  ...Object.fromEntries(['steam','magma','thunder','dust'].map((e,i)=>['color.'+e,[21,i]])),
  'law.fusionRegion':[21,4],'law.boundary':[21,5],'law.ampCapacity':[22,1],
  'color.aether':[20,4],'law.reference':[22,0],'law.symmetry':[23,0],'law.ampFollow':[24,0]}
const planarLaws=new Set<PaintLaw>(['core','coreRegion','fusionRegion','boundary','symmetry','reference','ampCapacity','ampFollow'])
export const PLANAR_COATING_REFINEMENT_COSTS=PLANAR_PAINT_STAGES.flatMap(id=>[scaledBill(id,.25),scaledBill(id,.5)])
const capacityCosts=PLANAR_PAINT_STAGES.slice(1).map(id=>scaledBill(id,.5))
const study = (key: string, requires: string[], chapter: number, row: number, bill: string,
  extra: Partial<ResearchDef> = {}) => defineResearch({
  id: key.startsWith('r.') ? key : 'r.coating.' + key,
  ...(planarTiers[key]?{tier:planarTiers[key],visibleAfterResearch:planarVisibility[key]}:{campaign:'coating' as const,chapter,tier:6,visibleAfter:'ending',requiresFlag:'ending'}),
  branch: 'boundary', requires,
  nameKey: 'rs.coating.' + key.replace('r.coating.', ''), descKey: 'rs.coating.' + key.replace('r.coating.', '') + '.desc',
  icon: 'inscription', col: planarPositions[key]?.[0]??chapter-1, row:planarPositions[key]?.[1]??row,
  cost: planarTiers[key]?PLANAR_COATING_COSTS[bill]:COATING_COSTS[bill][0], unlocks: {}, ...extra, retired: true,
})
study('entry', ['r.sub.curve','r.spiral'], 1, 0, 'entry', { unlocks: { tools: ['paint'], rules: ['paint.core','paint.coreRegion'] } })
study('law.coreRegion', ['r.coating.entry'], 1, 5, 'entry', {campaign:undefined,chapter:undefined,tier:1,visibleAfter:undefined,requiresFlag:undefined})
for (const [i, e] of (['earth', 'water', 'wind'] as const).entries()) study('color.' + e, ['r.coating.entry', ['r.square','r.hex','r.segment'][i]], 1, i + 1, e)
study('color.aether', ['r.coating.entry','r.pent'], 3, 4, 'aether')
for (const [i, e] of [...SECONDARY_ELEMENTS, ...TERNARY_ELEMENTS].entries()) {
  const chapter = i >= 6 ? 5 : i >= 4 ? 3 : 2
  const main = chapter === 5 ? 'ternary' : chapter === 3 ? 'binary' : 'spheres'
  const requires = ['r.coating.entry', ...(i<4?['r.fusion','r.ley']:['r.dimension.'+main]), ...(elementBases(e) ?? []).map(paintColorResearch)]
  study('color.' + e, [...new Set(requires)], chapter, i >= 6 ? i - 6 : i >= 4 ? i - 4 : i,
    chapter === 5 ? 'ternary' : chapter === 3 ? 'extended' : 'secondary')
}
export const COATING_LAW_STUDIES: Record<Exclude<PaintLaw, 'core'|'coreRegion'>, { chapter: number; requires: string[] }> = {
  reference: { chapter: 1, requires: ['r.coating.entry', 'r.sub.full'] },
  weave: { chapter: 2, requires: ['r.coating.entry', 'r.dimension.spheres'] },
  domain: { chapter: 2, requires: ['r.coating.law.weave', 'r.dimension.binaryGeometry'] },
  symmetry: { chapter: 3, requires: ['r.coating.entry', 'r.sub.follow3', 'r.symcap2'] },
  link: { chapter: 3, requires: ['r.coating.law.weave', 'r.dimension.link'] },
  duality: { chapter: 4, requires: ['r.coating.entry', 'r.dimension.duality'] },
  ampCapacity: { chapter: 1, requires: ['r.coating.entry', 'r.sub.full', 'r.amplifier'] },
  ampFollow: { chapter: 5, requires: ['r.coating.law.ampCapacity', 'r.sub.follow4'] },
  fusionRegion: {chapter:2,requires:['r.coating.entry','r.fusion','r.ley']},
  boundary: {chapter:2,requires:['r.coating.law.fusionRegion','r.ley2']},
}
for (const [law, data] of Object.entries(COATING_LAW_STUDIES)) study('law.' + law, data.requires, data.chapter, 6 + PAINT_LAWS.indexOf(law as PaintLaw), law,
  { branch: 'boundary', unlocks: { rules: ['paint.' + law] } })
study('capacity', ['r.coating.entry'], 2, 15, 'capacity', { campaign:undefined,chapter:undefined,tier:4,visibleAfter:undefined,visibleAfterResearch:'r.coating.entry',requiresFlag:undefined,col:25,row:0,
  levels: 5, levelCap: s => planarPaintGrade(s) - 1,
  costAt: level => capacityCosts[Math.min(4, level)], show: level => ({ cur: String([8,12,18,26,36,48][level]), next: String([8,12,18,26,36,48][Math.min(5,level+1)]) }) })
for (const [i, law] of PAINT_LAWS.entries()) {
  const tier=law==='core'||law==='coreRegion'?4:planarTiers['law.'+law]
  study('refine.' + law, [paintLawResearch(law)], law === 'core'||law==='coreRegion' ? 1 : COATING_LAW_STUDIES[law].chapter, i,
    'refine', { branch: 'deepen', levels: 12, gateRule: 'paint.' + law,
      ...(planarLaws.has(law)?{campaign:undefined,chapter:undefined,tier,visibleAfter:undefined,visibleAfterResearch:paintLawResearch(law),requiresFlag:undefined,col:20+(tier??1)-4,row:[...planarLaws].indexOf(law)}:{}),
      levelCap: s => (planarLaws.has(law)?planarPaintGrade(s):paintGrade(s)) * 2,
      costAt: level => (planarLaws.has(law)?PLANAR_COATING_REFINEMENT_COSTS:COATING_COSTS.refine)[Math.min(11, level)],
      show: level => {
        const make = (n: number) => paintCoefficient({ version: 1, mode:planarLaws.has(law)?'planar':undefined, grade: 6, budget: 48, colors: [], laws: [], levels: { [law]: n } }, law)
        const display=(n:number)=>String(Number(make(n).toFixed(4)))
        return { cur: display(level), next: display(Math.min(12, level + 1)) }
      },
    })
  defineRule({ id: 'paint.' + law, phase: 'structure', order: 500 + i,
    tier: law==='core'||law==='coreRegion'?1:law==='fusionRegion'||law==='symmetry'?2:law==='reference'?3:planarLaws.has(law)?4:6,
    nameKey: 'rule.paint.' + law, descKey: 'rule.paint.' + law + '.desc', hintKey: 'hint.paint.' + law,
    icon: 'inscription', discovery: 'research', research: paintLawResearch(law), evaluate: () => [],
    params: ctx => ({ v: ctx.paint ? paintCoefficient(ctx.paint, law) : PAINT_COEFFICIENTS[law][0] }),
  })
}
/** Public semantic names use existing elements, not ink inventory IDs. */
export const coatingElementName = (e: ElementId) => 'res.' + e

// Historical research IDs remain entitlement receipts, with one purchase entry in the star chart.
for (const s of PAINT_STARS) defineStar({
  id: s.id, sky: s.sky, nameKey: 'star.' + s.id, descKey: 'star.' + s.id + '.desc', cost: s.cost,
  tier: Math.max(s.sky==='paintDust'?1:s.sky==='paintCrown'?2:4,...s.research.map(id=>R.research.must(id).tier??1)),
  requires: s.requires, requiresResearch: s.research, x: s.x, y: s.y, resetOn: 'never',
})
