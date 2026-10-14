import {describe,it,expect,vi} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {emptyDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {deserialize,serialize} from '../src/core/save/save'
import {spatialDrawing} from '../src/core/spatial/drawing'
import {arrivalDrawing,arrivalPending,transitionFrame} from '../src/ui/spatial/dimensionTransitionModel'

const triangle=()=>addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:0}).doc
describe('dimension editor arrival',()=>{
  it('runs once after the actual unlock, excluding trials and the old popup flag',()=>{
    const g=new Game();expect(arrivalPending(g)).toBe(false)
    g.state.research.push('r.dimension.entry');g.state.dimensionProgress.introSeen=true
    expect(arrivalPending(g)).toBe(true);expect(arrivalPending(g,'trial')).toBe(false)
    g.state.dimensionProgress.studioArrivalSeen=true
    const restored=new Game(deserialize(serialize(g.state)))
    expect(arrivalPending(restored)).toBe(false)
  })
  it('prefers the current unsaved planar drawing without solving or changing it',()=>{
    const g=new Game(),doc=triangle(),before=serialize(g.state),solve=vi.spyOn(g,'analyzeDoc')
    const snapshot=arrivalDrawing(g,doc)
    expect(snapshot.doc).toEqual(doc);expect(snapshot.doc).not.toBe(doc)
    expect(serialize(g.state)).toBe(before);expect(solve).not.toHaveBeenCalled()
  })
  it('freezes referenced originals and keeps the latest planar draft as fallback',()=>{
    const g=new Game(),id=g.createDesign('original',triangle())
    const doc=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.5,did:Number(id.slice(1)),rot:0}).doc
    g.state.studioDrafts={'2':{name:'unfinished',doc}}
    const snapshot=arrivalDrawing(g)
    g.state.designs[id].doc.shapes[0].p.R=.2
    expect(snapshot.doc).toEqual(doc);expect(snapshot.refs[id].shapes[0].p.R).toBe(.6)
    expect(spatialDrawing(snapshot.doc,k=>snapshot.refs[k]).paths.length).toBeGreaterThan(0)
  })
  it('switches only under the full light veil and fades into the editor at six seconds',()=>{
    expect(transitionFrame(2.39).crossed).toBe(false)
    expect(transitionFrame(2.4).veil).toBe(1)
    expect(transitionFrame(2.4).crossed).toBe(true)
    expect(transitionFrame(5.8).opacity).toBeLessThan(.2)
    expect(transitionFrame(6).done).toBe(true)
    expect(transitionFrame(.45,true).crossed).toBe(true)
    expect(transitionFrame(1.1,true).done).toBe(true)
  })
  it('bounds cinematic sampling independently from full display and original geometry',()=>{
    let doc=emptyDoc();for(let i=0;i<100;i++)doc=addShape(doc,'circle',{cx:0,cy:0,r:.1+i*.008}).doc
    const before=JSON.stringify(doc),small=spatialDrawing(doc,undefined,{points:300,circleSegments:16})
    expect(small.paths.reduce((n,p)=>n+p.points.length,0)).toBeLessThanOrEqual(300)
    expect(spatialDrawing(doc).paths.length).toBe(100)
    expect(JSON.stringify(doc)).toBe(before)
  })
  it('retains the real sub-ring and mirrored source in cinematic presentation',()=>{
    const leaf=addShape(emptyDoc(),'segment',{x1:.1,y1:.2,x2:.4,y2:.3}).doc
    const doc=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.5,rot:0,w:-1,did:2}).doc
    const paths=spatialDrawing(doc,()=>leaf,{nativePlanar:true}).paths
    expect(paths).toHaveLength(2)
    expect(paths[0].closed).toBe(true)
    expect(paths[1].points[0].y).toBeCloseTo(-.1)
    expect(doc.shapes[0].p.w).toBe(-1)
  })
})
