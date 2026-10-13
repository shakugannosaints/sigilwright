import { defineRule } from '../../core/registry'
import { SOLID_ELEMENTS } from '../../core/spatial/solids'
for(const kind of Object.keys(SOLID_ELEMENTS))defineRule({dimension:3,id:`core.space.${kind}`,phase:'core',order:100,tier:6,
  nameKey:`rule.core.space.${kind}`,descKey:`rule.core.space.${kind}.desc`,icon:'tri',discovery:'research',research:'r.dimension.solids',evaluate:()=>[]})
for(const [id,phase,research]of [['circumsphere','structure',undefined],['insphere','structure',undefined],['ternary','derive','r.dimension.ternary'],['symmetry','global','r.dimension.compound']] as const)
  defineRule({dimension:3,id:`st.space.${id}`,phase,order:100,tier:6,nameKey:`rule.st.space.${id}`,descKey:`rule.st.space.${id}.desc`,icon:id==='ternary'?'fusion':'circle',
    params:(ctx):Record<string,number>=>id==='circumsphere'?{v:5*ctx.tune('st.circum.mul',1)}:id==='insphere'?{v:ctx.tune('st.incircle.mul',1.5)}:{},
    discovery:research?'research':'explore',research,hintKey:`hint.st.space.${id}`,evaluate:()=>[]})
