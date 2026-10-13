import { defineNodeType, defineResearch, defineResource, defineStat } from '../../core/registry'
import { ELEMENT_COLORS, FUSION_RECIPES } from '../../core/elements'
import { EXTENDED_FUSED_ELEMENTS, TERNARY_ELEMENTS } from '../../core/sigil/types'
import { addFlow, compact, fuseRecipeFlow, times, zeroFlow } from '../../core/graph/types'
import { unitTotal } from './nodes'
import Decimal from 'break_eternity.js'

for(const [i,e] of [...EXTENDED_FUSED_ELEMENTS,...TERNARY_ELEMENTS].entries()) {
  defineResource({id:e,nameKey:`res.${e}`,glyph:i<2?'熔':'三',color:ELEMENT_COLORS[e],kind:'element',element:e,condense:i<2?5:10,resetOn:'reforge'})
  defineStat({id:`${e}.mul`,base:1,nameKey:`res.${e}`})
}
defineStat({id:'dimension.stage',base:0})
defineStat({id:'dimension.capacity',base:64,nameKey:'stat.dimension.capacity'})
defineStat({id:'dimension.depth',base:2})
defineStat({id:'dimension.plane',base:0})
defineStat({id:'dimension.fusion.mul',base:1})
const stages:{id:string;icon:string;cost:Record<string,string>}[]=[
  {id:'entry',icon:'sub',cost:{}},
  {id:'spheres',icon:'circle',cost:{insight:'1e84',aether:'3e55'}},
  {id:'binary',icon:'fusion',cost:{insight:'3e84',aether:'9e55'}},
  {id:'solids',icon:'tri',cost:{fireWind:'8e60',earthWater:'8e60'}},
  {id:'ternary',icon:'fusion',cost:{fireWind:'2e61',earthWater:'2e61',insight:'9e84'}},
  {id:'compound',icon:'sub',cost:{fireEarthWater:'5e61',fireEarthWind:'5e61',fireWaterWind:'5e61',earthWaterWind:'5e61'}},
]
for(const [i,s] of stages.entries())defineResearch({id:`r.dimension.${s.id}`,branch:'boundary',tier:6,visibleAfter:'ending',requiresFlag:'ending',
  nameKey:`rs.dimension.${s.id}`,descKey:`rs.dimension.${s.id}.desc`,icon:s.icon,cost:s.cost,
  requires:i?[`r.dimension.${stages[i-1].id}`]:[],col:i,row:0,
  unlocks:s.id==='spheres'?{rules:['st.space.binary']}:s.id==='binary'?{rules:['st.space.binaryComplete']}:s.id==='ternary'?{nodes:['fusion3'],rules:['st.space.ternary']}:s.id==='compound'?{rules:['st.space.symmetry']}:s.id==='solids'?{rules:['tetrahedron','cube','octahedron','icosahedron','dodecahedron'].map(k=>`core.space.${k}`)}:{},mods:[{stat:'dimension.stage',op:'add',value:1,source:`r.dimension.${s.id}`}],
})
for(const p of [
  {id:'planeOffset',requires:['spheres'],main:1,col:1},
  {id:'planeConstruct',requires:['binary','planeOffset'],main:3,col:3},
  {id:'planeFree',requires:['solids','planeConstruct'],main:4,col:4},
])defineResearch({id:`r.dimension.${p.id}`,branch:'boundary',tier:6,visibleAfter:'ending',requiresFlag:'ending',
  requires:p.requires.map(id=>`r.dimension.${id}`),col:p.col,row:2,icon:'sub',nameKey:`rs.dimension.${p.id}`,descKey:`rs.dimension.${p.id}.desc`,
  cost:Object.fromEntries(Object.entries(stages[p.main].cost).map(([k,v])=>[k,new Decimal(v).mul(.25).toExponential(2)])),unlocks:{},
  mods:[{stat:'dimension.plane',op:'add',value:1,source:`r.dimension.${p.id}`}],
})
for(const p of [
  {id:'link',main:3,requires:'binary',col:3},
  {id:'duality',main:4,requires:'solids',col:4},
])defineResearch({id:`r.dimension.${p.id}`,branch:'boundary',tier:6,visibleAfter:'ending',requiresFlag:'ending',requires:[`r.dimension.${p.requires}`],col:p.col,row:3,icon:p.id==='link'?'circle':'tri',
  nameKey:`rs.dimension.${p.id}`,descKey:`rs.dimension.${p.id}.desc`,cost:Object.fromEntries(Object.entries(stages[p.main].cost).map(([k,v])=>[k,new Decimal(v).mul(.25).toExponential(2)])),unlocks:{rules:[`st.space.${p.id}`]},mods:[]})
defineResearch({id:'r.dimension.capacity',branch:'boundary',tier:6,visibleAfter:'ending',requiresFlag:'ending',requires:['r.dimension.solids'],col:4,row:1,
  nameKey:'rs.dimension.capacity',descKey:'rs.dimension.capacity.desc',icon:'capacity',cost:{fireWind:'8e60',earthWater:'8e60'},growth:4,levels:12,
  unlocks:{},modsAt:n=>[{stat:'dimension.capacity',op:'add',value:n*32,source:'r.dimension.capacity'}]})
defineResearch({id:'r.dimension.depth',branch:'boundary',tier:6,visibleAfter:'ending',requiresFlag:'ending',requires:['r.dimension.compound'],col:6,row:0,
  nameKey:'rs.dimension.depth',descKey:'rs.dimension.depth.desc',icon:'sub',cost:{fireEarthWater:'1.5e62',earthWaterWind:'1.5e62'},unlocks:{},
  mods:[{stat:'dimension.depth',op:'add',value:1,source:'r.dimension.depth'}]})
export const TERNARY_RECIPES=FUSION_RECIPES.filter(r=>r.research==='r.dimension.ternary')
defineNodeType({id:'fusion3',nameKey:'node.fusion3',descKey:'node.fusion3.desc',icon:'fusion',usesSlot:false,unlock:'r.dimension.ternary',
  ports:()=>[{id:'in',dir:'in'},{id:'out',dir:'out'}],
  solve(node,input,env){
    const flow=Object.values(input).reduce(addFlow,zeroFlow()),index=Math.max(0,Math.min(TERNARY_RECIPES.length-1,Math.floor(node.cfg?.recipe??0))),recipe=TERNARY_RECIPES[index]
    if(env.stats.get('dimension.stage')<5)return {out:{out:flow},produce:{},info:{in:unitTotal(flow,env),made:0,recipe:index}}
    const gain=env.stats.getD('dimension.fusion.mul').mul(env.stats.getD(`${recipe.product}.mul`)).mul(recipe.yield)
    const batches=recipe.ingredients.reduce((a,i)=>Decimal.min(a,new Decimal(flow[i.element]).div(i.amount)),new Decimal(Infinity))
    const out=fuseRecipeFlow(flow,recipe.ingredients,recipe.product,gain)
    return {out:{out},produce:{},info:{in:unitTotal(flow,env),made:times(compact(batches),compact(gain)),recipe:index}}
  },
})
