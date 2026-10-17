import { R, defineResearch, defineResource, defineRule, defineStat } from '../../core/registry'
import { EXTENDED_FUSED_ELEMENTS, TERNARY_ELEMENTS } from '../../core/sigil/types'
import { ELEMENT_COLORS, elementResearch } from '../../core/elements'
import { planarTriconfluences } from '../../core/sigil/triconfluence'

export const POST_ELEMENTS = [...EXTENDED_FUSED_ELEMENTS, ...TERNARY_ELEMENTS]
/** Fixed bills calibrated offline; never priced according to player income. */
export const POST_ELEMENT_PRICES: Record<string, Record<string, string>> = {
  "fireWind": {
    "seal": "8.48e71"
  },
  "sample.fireWind": {
    "fireWind": "3.89e173"
  },
  "earthWater": {
    "fireWind": "9.97e173"
  },
  "sample.earthWater": {
    "earthWater": "1.03e174"
  },
  "threefold": {
    "fireWind": "9.97e173",
    "earthWater": "1.03e174"
  },
  "fireEarthWater": {
    "earthWater": "1.37e174"
  },
  "sample.fireEarthWater": {
    "fireEarthWater": "1.57e173"
  },
  "fireEarthWind": {
    "fireEarthWater": "2.35e173"
  },
  "sample.fireEarthWind": {
    "fireEarthWind": "1.16e173"
  },
  "fireWaterWind": {
    "fireEarthWind": "2.53e173"
  },
  "earthWaterWind": {
    "fireWaterWind": "2.27e173"
  },
  "sample.fireWaterWind": {
    "fireWaterWind": "1e178"
  },
  "sample.earthWaterWind": {
    "earthWaterWind": "4e179"
  }
}

const names = ['燎','泽','陶','烬','雾','壤']
for (const [i,e] of POST_ELEMENTS.entries()) {
  defineResource({ id:e,nameKey:'res.'+e,glyph:names[i],color:ELEMENT_COLORS[e],kind:'element',element:e,condense:i<2?4:6,resetOn:'reforge' })
  defineStat({ id:e+'.mul',base:1 }); defineStat({ id:'tune.elements.'+e,base:0 })
  const previous=i===0?['r.fusion','r.sub.follow4']:i===1?[elementResearch(POST_ELEMENTS[i-1])!]
    :i===2?['r.elements.threefold']:[elementResearch(POST_ELEMENTS[i-1])!]
  defineResearch({ id:elementResearch(e)!,nameKey:'rs.elements.'+e,descKey:'rs.elements.'+e+'.desc',icon:'confluence',
    tier:6,visibleAfter:'ending',requiresFlag:'ending',branch:'boundary',col:26+i,row:0,
    requires:previous,cost:POST_ELEMENT_PRICES[e],unlocks:{},mods:[{stat:'tune.elements.'+e,op:'add',value:1,source:elementResearch(e)!}] })
  defineResearch({ id:'r.elements.sample.'+e,nameKey:'rs.elements.sample.'+e,descKey:'rs.elements.sample.'+e+'.desc',icon:'inscription',
    tier:6,visibleAfter:'ending',requiresFlag:'ending',branch:'boundary',col:26+i,row:1,
    requires:[elementResearch(e)!],cost:POST_ELEMENT_PRICES['sample.'+e],unlocks:{} })
}
defineResearch({ id:'r.elements.threefold',nameKey:'rs.elements.threefold',descKey:'rs.elements.threefold.desc',icon:'confluence',
  tier:6,visibleAfter:'ending',requiresFlag:'ending',branch:'boundary',col:28,row:2,
  requires:EXTENDED_FUSED_ELEMENTS.map(e=>elementResearch(e)!),cost:POST_ELEMENT_PRICES.threefold,unlocks:{rules:['dv.triconfluence']} })
defineRule({ id:'dv.triconfluence',phase:'derive',order:2,tier:6,nameKey:'rule.dv.triconfluence',descKey:'rule.dv.triconfluence.desc',
  hintKey:'hint.rule.dv.triconfluence',icon:'confluence',discovery:'research',research:'r.elements.threefold',evaluate:()=>[],
  params:()=>({v:.65}),derive:planarTriconfluences,
  recognize(f,ctx){
    if(ctx.tune('elements.fireWind',0)<1||ctx.tune('elements.earthWater',0)<1)return []
    const cores=['core.tri','core.square','core.hex','core.spokes'].flatMap(id=>R.rules.must(id).evaluate(f,ctx).flatMap(h=>h.newCore?[h.newCore]:[]))
    const proof={...ctx,paintFusionGain:undefined,tune:(id:string,fallback:number)=>id.startsWith('elements.')?1:ctx.tune(id,fallback)}
    return planarTriconfluences({...f,cores},proof,new Map(cores.map(c=>[c.id,1])))
      .map(h=>({highlight:h.highlight,sourceIds:h.sourceIds,domainIds:h.domainIds}))
  } })
