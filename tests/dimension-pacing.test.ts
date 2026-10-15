import {describe,expect,it} from 'vitest'
import {playDimensionRoute} from '../tools/simulator/dimension-route'
import {hasDifferentPlaneDirections,composeRotation} from '../src/core/spatial/math'
import {R} from '../src/core/registry'
import {compareGrowthMilestone} from '../tools/simulator/coating-comparison'
describe('dimension learning and fixed-price pacing',()=>{
 it.each(['geometry','rings','furnaces'] as const)('completes the %s route with real payments, native source replacement and finite consolidation',route=>{
  const {game:g,report:r}=playDimensionRoute(true,route,{coating:true})
  expect(r.complete).toBe(true);expect(r.slots).toBeLessThanOrEqual(r.slotBudget)
  expect(r.maximumWait).toBeLessThanOrEqual(1200);expect(g.worldAnalysis()?.complete).toBe(true);expect(g.state.worldEnding).toBeDefined()
  expect(r.milestones.find(m=>m.name==='binary')!.solidCores).toBe(0)
  expect(r.milestones.find(m=>m.name==='solid-sources')!.solidCores).toBeGreaterThanOrEqual(4)
  expect(g.state.blueprint.nodes.find(n=>n.id==='gp-source-10')?.design).toBeTruthy()
  expect(g.state.designOrder.filter(id=>g.state.designs[id].name.startsWith('World assembly'))).toHaveLength(2)
  expect(g.state.designOrder.flatMap(id=>g.state.designs[id].doc.spatial?.objects.filter(o=>o.kind==='reference')??[])).toHaveLength(4)
  if(route!=='furnaces')expect(r.waits.some(w=>w.research==='support')).toBe(false)
 },120000)
 it('makes later bills favor real native sources, at identical paid investment and wiring',()=>{
  const comparisons:ReturnType<typeof compareGrowthMilestone>[]=[]
  playDimensionRoute(true,'geometry',{coating:true,onMilestone:(name,g)=>{if(['solid-sources','ternary'].includes(name))comparisons.push(compareGrowthMilestone(name,g))}})
  for(const c of comparisons){expect(c.samePaidInvestment).toBe(true);expect(c.actual.worldComplete).toBe(true);expect(c.planarSources.worldComplete).toBe(true);expect(c.actual.grossFundingSeconds!).toBeLessThan(c.planarSources.grossFundingSeconds!/1e6)}
 },120000)
 it('allows graduation without buying coloring',()=>{const {game:g,report:r}=playDimensionRoute(true,'geometry');expect(r.complete).toBe(true);expect(g.state.research.some(id=>id.startsWith('r.coating.'))).toBe(false)},120000)
 it('offers support as an optional way to cooperate instead of a core prerequisite',()=>{expect(R.research.must('r.dimension.worldCore').requires).toEqual(['r.dimension.compound'])})
 it('recognizes YZ orientation, rejects in-plane spins and opposite normals, and is rotation invariant',()=>{expect(hasDifferentPlaneDirections([{},{ry:Math.PI/2}])).toBe(true);expect(hasDifferentPlaneDirections([{},{rz:Math.PI/2}])).toBe(false);expect(hasDifferentPlaneDirections([{},{rx:Math.PI}])).toBe(false);const a={rx:.4,ry:.8,rz:1.2};expect(hasDifferentPlaneDirections([composeRotation(a,{}),composeRotation(a,{ry:Math.PI/2})])).toBe(true)})
})
