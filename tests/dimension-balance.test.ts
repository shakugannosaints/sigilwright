import {buildWorldRoute} from './fixtures/worldRoutes'
import {expect,it} from 'vitest'
import '../src/content'
import {TERNARY_ELEMENTS} from '../src/core/sigil/types'
import {writeFileSync,mkdirSync} from 'node:fs'
it('records three complete chains using the same fixed graduation progress and construction budget',()=>{
 const report=Object.fromEntries((['geometry','rings','furnaces'] as const).map(route=>{const g=buildWorldRoute(route),w=g.worldAnalysis()!,core=g.flow.nodes.get(g.state.spatialWorld.core!)!,env=g.nodeEnv(g.state.blueprint.nodes.find(n=>n.id===g.state.spatialWorld.core)!);expect(w.complete,route+JSON.stringify(w.issues)).toBe(true);expect(w.nonCoplanar&&w.crossBenefit).toBe(true);g.tick(60,0);expect(g.state.flags['dimension.ending'],route+' '+JSON.stringify(g.flow.nodes.get(g.state.spatialWorld.core!)?.info)).toBe(1);return[route,{load:w.load,capacity:w.capacity,slots:g.slotsUsed(),unit:env.unit.toString(),rates:Object.fromEntries([...TERNARY_ELEMENTS,'aether'].map(e=>[e,g.rate(e).toString()])),core:core.info,seconds:g.state.spatialWorld.run.seconds}] }));
 if(process.env.DIMENSION_BALANCE_REPORT){mkdirSync('F:/temp/codex/dimension-chapters',{recursive:true});writeFileSync('F:/temp/codex/dimension-chapters/balance.json',JSON.stringify(report,null,2))}
 expect(Object.keys(report)).toHaveLength(3)
},30000)
