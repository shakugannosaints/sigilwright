import {describe,expect,it} from 'vitest'
import {playDimensionRoute} from '../tools/simulator/dimension-route'
import {hasDifferentPlaneDirections,composeRotation} from '../src/core/spatial/math'
import {R} from '../src/core/registry'
describe('dimension learning and fixed-price pacing',()=>{
 it.each(['geometry','rings','furnaces'] as const)('completes the %s route with real bills and no funding wait above ten minutes',route=>{const {game:g,report:r}=playDimensionRoute(true,route);expect(r.complete).toBe(true);expect(r.slots).toBeLessThanOrEqual(r.slotBudget);expect(r.maximumWait).toBeLessThanOrEqual(600);expect(r.maximumOptionalWait).toBeLessThanOrEqual(600);expect(g.worldAnalysis()?.complete).toBe(true);expect(g.state.worldEnding).toBeDefined();for(const w of [...r.waits,...r.optional])expect(w.seconds,w.research+' '+w.bottleneck).toBeLessThanOrEqual(600);if(route!=='furnaces')expect(r.waits.some(w=>w.research==='support')).toBe(false)},120000)
 it('also keeps the modest construction route below the same wall',()=>{const {report:r}=playDimensionRoute(false);expect(r.maximumWait).toBeLessThanOrEqual(600);expect(r.complete).toBe(true)},120000)
 it('offers support as an optional way to cooperate instead of a core prerequisite',()=>{expect(R.research.must('r.dimension.worldCore').requires).toEqual(['r.dimension.compound'])})
 it('recognizes YZ orientation, rejects in-plane spins and opposite normals, and is rotation invariant',()=>{expect(hasDifferentPlaneDirections([{},{ry:Math.PI/2}])).toBe(true);expect(hasDifferentPlaneDirections([{},{rz:Math.PI/2}])).toBe(false);expect(hasDifferentPlaneDirections([{},{rx:Math.PI}])).toBe(false);const a={rx:.4,ry:.8,rz:1.2};expect(hasDifferentPlaneDirections([composeRotation(a,{}),composeRotation(a,{ry:Math.PI/2})])).toBe(true)})
})
