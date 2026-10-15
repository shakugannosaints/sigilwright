import {expect,it} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {deserialize,serialize} from '../src/core/save/save'
import {playDimensionRoute} from '../tools/simulator/dimension-route'

it('preserves paid six-stage progress, internal production and the exact 60-second finale across reload',()=>{
 let checkpoint=''
 const {report}=playDimensionRoute(true,'geometry',{onMilestone:(name,g)=>{if(name==='compound')checkpoint=serialize(g.state)}})
 expect(report.complete).toBe(true);expect(checkpoint).not.toBe('')
 const g=new Game(deserialize(checkpoint)),bill=g.researchCost('r.dimension.worldCore'),wait=g.timeToAfford(bill)
 expect(Number.isFinite(wait)).toBe(true);if(wait>0)g.tick(Math.ceil(wait)+1,0)
 expect(g.research('r.dimension.worldCore')).toBe(true)
 const core=g.ensureWorldCore()!,tail=g.state.blueprint.links.find(l=>l.to==='gp-split')!
 g.disconnect([tail.id]);expect(g.connect(tail.from,tail.fromPort,core,'in')).toBeTruthy();expect(g.connect(core,'out',tail.to,tail.toPort)).toBeTruthy()
 g.setNodeCfg(core,{externalOpen:0});g.tick(30,0)
 expect(g.state.flags['dimension.ending']).toBeUndefined();expect(g.state.spatialWorld.run.seconds).toBeCloseTo(30)
 const h=new Game(deserialize(serialize(g.state)));h.tick(29,0)
 expect(h.state.flags['dimension.ending']).toBeUndefined();expect(h.state.spatialWorld.run.seconds).toBeCloseTo(59)
 h.tick(1,0);expect(h.state.flags['dimension.ending']).toBe(1)
 expect(h.state.ward).toBe(6);expect(h.state.dimensionProgress.guideDone).toEqual([])
 expect(h.state.worldEnding).toBeDefined()
 for(const practice of ['orientation','binary','supply','solid','ternary'] as const)expect(h.state.dimensionProgress.practices[practice]).toBeDefined()
 const memory=JSON.stringify(h.state.worldEnding);h.tick(10,0);expect(JSON.stringify(h.state.worldEnding)).toBe(memory)
},120000)
