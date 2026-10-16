import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game,designP } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape,deleteShapes,duplicateShapes,geometryDoc,transformShapes } from '../src/core/sigil/ops'
import { emptyDoc,type ElementId,type SigilDoc } from '../src/core/sigil/types'
import { xfReflect,xfRotate,xfScale,xfTranslate } from '../src/core/sigil/xf'
import { confluenceBand,confluenceBandAt } from '../src/core/paint/confluence'
import { areaColorAt,fillArea,validAreaPaint } from '../src/core/paint/areas'
import { editStroke,defaultPaintEditor } from '../src/core/paint/drawing'
import type { FillEdge } from '../src/core/paint/types'
import { areaCoverage } from '../src/core/paint/area-coverage'
import { serialize,deserialize } from '../src/core/save/save'
import { runCommand } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'
import { exampleDrawing,referenceExamples,EXAMPLE_PAINT } from '../src/ui/codex/referenceExamples'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'

const example=(id:string)=>exampleDrawing(referenceExamples().find(e=>e.id===id)!).doc
const raw=()=>({...example('paint-fusionRegion'),areaPaint:undefined})
function game(){
  const g=new Game();g.state.ward=6;g.state.life.precisionBest=.02
  for(const r of R.research.all())if(!r.campaign&&(!r.retired||r.id.startsWith('r.coating.')))g.state.research.push(r.id)
  g.state.researchLv['r.coating.capacity']=5
  for(const r of R.rules.all())if((r.tier??1)<=6)g.state.rules[r.id]='mastered'
  g.invalidate();return g
}
const result=(g:Game,d:SigilDoc)=>g.economicForDoc(d)!
const line=(g:Game,d:SigilDoc)=>result(g,d).paint!.lines.find(l=>l.law==='fusionRegion'&&l.element==='magma')!
function band(d:SigilDoc,width=.2,color:ElementId='magma',strength=1){
  const area=confluenceBandAt(d,{x:0,y:0},width)!
  expect(area).toBeDefined()
  return fillArea(d,area.loops,color,strength)
}
const rectangle=(x1:number,y1:number,x2:number,y2:number):FillEdge[][]=>{
  const ps=[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]
  return [ps.map((p,i)=>({shape:'$frozen',path:0,curve:{t:'seg',a:p,b:ps[(i+1)%4]},from:0,to:1}))]
}

describe('equivalent planar product fills and actual confluence bands',()=>{
  it.each([.01,.05,.2,.65,.8])('gives a closed band of relative width %s the full-fill output and quota, leaving the center empty',width=>{
    const g=game(),d=raw(),full=example('paint-fusionRegion'),painted=band(d,width),a=result(g,full),b=result(g,painted)
    expect(areaColorAt(painted,{x:0,y:0})).toBeUndefined()
    expect(areaColorAt(painted,{x:.249,y:0})?.color).toBe('magma')
    expect(validAreaPaint(painted.areaPaint)).toBe(true)
    expect(geometryDoc(painted)).toEqual(geometryDoc(d));expect(designP(g.analyzeDoc(painted))).toBe(designP(g.analyzeDoc(d)))
    expect(b.paint!.regionsComplete).toBe(true);expect(line(g,painted).fusionCoverage!.band).toBeCloseTo(1,7)
    expect(line(g,painted).score).toBeCloseTo(1,7)
    expect(b.output.magma.div(a.output.magma).toNumber()).toBeCloseTo(1,8)
    expect(b.output.magma.div(result(g,d).output.magma).toNumber()).toBeCloseTo(1.15,8)
    expect(b.output.fire.eq(a.output.fire)).toBe(true);expect(b.output.earth.eq(a.output.earth)).toBe(true)
    expect(b.paint!.used).toBeCloseTo(a.paint!.used,7)
  })
  it('takes the better coverage without stacking area, thickness, layers, split arcs or duplicate circles',()=>{
    const g=game(),d=raw(),plain=band(d),full=band(example('paint-fusionRegion'))
    let layered=plain
    for(const w of [.1,.2,.4,.6])layered=band(layered,w)
    layered=addShape(layered,'circle',{cx:-.25,cy:0,r:.5}).doc
    const fills=layered.areaPaint!.fills
    layered={...layered,areaPaint:{version:1,nextId:1000,fills:[...fills,...fills.map((f,i)=>({...f,id:900+i,loops:f.loops.map(loop=>loop.flatMap(e=>Array.from({length:4},(_,j)=>({...e,from:e.from+(e.to-e.from)*j/4,to:e.from+(e.to-e.from)*(j+1)/4}))))}))]}}
    for(const candidate of [full,layered]){
      expect(result(g,candidate).output.magma.div(result(g,plain).output.magma).toNumber()).toBeCloseTo(1,7)
      expect(result(g,candidate).paint!.used).toBeCloseTo(result(g,plain).paint!.used,7)
    }
    expect(areaCoverage(plain).used).toBeLessThan(areaCoverage(example('paint-fusionRegion')).used)
  })
  it('carries the open center when duplicating an entire confluence and shares one law charge across real copies',()=>{
    const g=game(),d=band(raw()),ids=d.shapes.map(s=>s.id)
    const small=transformShapes(transformShapes(d,ids,xfScale(.4)),ids,xfTranslate({x:-.4,y:0}))
    const copies=duplicateShapes(small,ids,{x:.8,y:0}).doc
    for(const x of [-.4,.4]){
      expect(areaColorAt(copies,{x,y:0})).toBeUndefined()
      expect(areaColorAt(copies,{x:x+.249*.4,y:0})?.color).toBe('magma')
    }
    expect(validAreaPaint(copies.areaPaint)).toBe(true)
    const painted=result(g,copies),blank=result(g,{...copies,areaPaint:undefined})
    expect(painted.paint!.lines.filter(l=>l.law==='fusionRegion')).toHaveLength(2)
    expect(painted.output.magma.div(blank.output.magma).toNumber()).toBeCloseTo(1.15,7)
    expect(painted.paint!.used).toBeCloseTo(8,7)
    const coincident=duplicateShapes(d,ids,{x:0,y:0}).doc
    expect(result(g,coincident).output.magma.div(result(g,d).output.magma).toNumber()).toBeCloseTo(1,7)
    expect(result(g,coincident).paint!.used).toBeCloseTo(8,7)
  })
  it('integrates missing boundary length and final overpainting instead of trusting a closed-loop record',()=>{
    const g=game(),d=band(raw()),half=fillArea(d,rectangle(-2,-2,0,2)),wrong=fillArea(d,rectangle(-2,-2,0,2),'steam')
    for(const candidate of [half,wrong]){
      expect(line(g,candidate).fusionCoverage!.band).toBeCloseTo(.25,7)
      expect(line(g,candidate).score).toBeCloseTo(.25,7)
      expect(result(g,candidate).output.magma.div(result(g,raw()).output.magma).toNumber()).toBeCloseTo(1+.15*.25,7)
    }
    expect(line(g,band(raw(),.2,'magma',.5)).score).toBeCloseTo(.25,7)
    expect(line(g,band(raw(),.2,'steam')).score).toBe(0)
  })
  it('does not confuse an interior decorative ring or product-colored strokes with the real overlap perimeter',()=>{
    const g=game(),d=raw(),inner=confluenceBand({id:'$frozen',c:{x:-.25,y:0},r:.44},{id:'$frozen',c:{x:.25,y:0},r:.44},.2)!
    const decorated=fillArea(d,inner.loops,'magma'),strokes=editStroke(d,['s1','s2'],[{from:0,to:1}],'magma')
    expect(line(g,decorated).fusionCoverage!.band).toBe(0)
    expect(line(g,decorated).score).toBeLessThan(.25)
    expect(line(g,strokes).score).toBe(0)
  })
  it('supports the existing Boundary Segments law with the same true arcs, output and quota as a full fill',()=>{
    const g=game(),full=example('paint-boundary'),thin=example('paint-boundary-band'),a=result(g,full),b=result(g,thin)
    expect(line(g,thin).fusionCoverage!.area).toBeLessThan(1)
    expect(b.paint!.lines.find(l=>l.law==='boundary'&&l.element==='magma')!.score).toBeCloseTo(1,7)
    expect(b.output.magma.div(a.output.magma).toNumber()).toBeCloseTo(1,7)
    expect(b.paint!.used).toBeCloseTo(a.paint!.used,7)
    expect(areaColorAt(thin,{x:0,y:0})).toBeUndefined()
  })
  it('leaves geometric eligibility, color research and the ordinary source allocation in charge',()=>{
    const g=game(),d=band(raw()),noSource=deleteShapes(d,['s4'])
    expect(result(g,noSource).output.magma.eq(0)).toBe(true)
    const moved=transformShapes(d,['s2'],xfTranslate({x:.05,y:0}))
    expect(result(g,moved).output.magma.eq(0)).toBe(true)
    g.state.research=g.state.research.filter(id=>id!=='r.coating.color.magma');g.invalidate()
    expect(line(g,d).score).toBe(0)
    expect(result(g,d).output.magma.div(result(g,raw()).output.magma).toNumber()).toBeCloseTo(1)
    const noCircles={...d,shapes:d.shapes.filter(s=>!['s1','s2'].includes(s.id))}
    expect(result(g,noCircles).output.magma.eq(0)).toBe(true)
  })
  it('keeps physical-boundary scoring invariant under rotation, reflection and scale',()=>{
    const g=game(),d=band(raw())
    for(const xf of [xfRotate(.71),xfReflect(.19),xfScale(.63)]){
      const moved=transformShapes(d,d.shapes.map(s=>s.id),xf),blank={...moved,areaPaint:undefined}
      expect(result(g,moved).paint!.regionsComplete).toBe(true)
      expect(line(g,moved)).toBeDefined()
      expect(line(g,moved).score).toBeCloseTo(1,7)
      expect(result(g,moved).output.magma.div(result(g,blank).output.magma).toNumber()).toBeCloseTo(1.15,7)
      expect(validAreaPaint(moved.areaPaint)).toBe(true)
    }
  })
  it('does not charge a second law for the two equivalent coverages or grant decorative width a budget advantage',()=>{
    const g=game();g.state.researchLv['r.coating.capacity']=0;g.invalidate()
    for(const d of [example('paint-fusionRegion'),band(raw(),.01),band(raw(),.8)]){
      const r=result(g,d)
      expect(r.paint!.used).toBeCloseTo(8);expect(r.paint!.dilution).toBeCloseTo(1)
      expect(r.paint!.usage!.fusionRegion).toBeCloseTo(8)
    }
  })
  it('keeps imported planar modules on the existing spatial coloring rules',()=>{
    const g=game();g.state.flags.ending=1
    for(const r of R.research.all())if(r.campaign==='dimension')g.state.research.push(r.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered'
    g.invalidate()
    const values=[raw(),example('paint-fusionRegion'),band(raw())].map(d=>{
      const id=g.createDesign('Planar input',d),space=addSpatial(emptySpatialDoc(),'planar',{did:Number(id.slice(1)),scale:.4})
      return result(g,space)
    })
    expect(values[0].output.magma.gt(0)).toBe(true)
    for(const value of values.slice(1)){
      expect(value.output.magma.div(values[0].output.magma).toNumber()).toBeCloseTo(1,7)
      expect(value.paint!.lines.some(l=>l.fusionCoverage)).toBe(false)
    }
  })
  it('uses ordinary commands in both reproducible examples and keeps new choices through save loading',()=>{
    const g=game(),d=example('paint-fusion-band')
    expect(line(g,d).score).toBeCloseTo(1,7)
    const command=runCommand('fill x=0 y=0 color=magma range=confluence width=.2',{doc:raw(),selection:[],unlocked:()=>true,num:tryEvaluate,paint:EXAMPLE_PAINT})
    expect(command.ok).toBe(true);expect(command.doc).toEqual(d)
    expect(runCommand('fill range=confluence width=2 color=magma',{doc:raw(),selection:[],unlocked:()=>true,num:tryEvaluate,paint:EXAMPLE_PAINT}).ok).toBe(false)
    const id=g.createDesign('Band',d)
    g.state.studioDraft={designId:id,name:'Band',doc:d,editor:{tool:'paint',planarPaint:{...defaultPaintEditor(),fillRange:'confluence',fusionWidth:.37}}}
    const loaded=deserialize(serialize(g.state))
    expect(loaded.studioDraft!.editor!.planarPaint).toMatchObject({fillRange:'confluence',fusionWidth:.37})
    expect(loaded.designs[id].doc).toEqual(d)
  })
  it('offers bands only on real overlapping circles and preserves the clicked geometry for asymmetric overlaps',()=>{
    const g=game(),d=raw(),guide={...d,shapes:d.shapes.map(s=>s.id==='s2'?{...s,guide:true}:s)}
    expect(confluenceBandAt(guide,{x:0,y:0})).toBeUndefined()
    for(const x of [0,1,1.1])expect(confluenceBand({id:'x',c:{x:0,y:0},r:.5},{id:'y',c:{x,y:0},r:.5})).toBeUndefined()
    let uneven=addShape(emptyDoc(),'circle',{cx:-.25,cy:0,r:.6}).doc
    uneven=addShape(uneven,'circle',{cx:.25,cy:0,r:.4}).doc
    const painted=band(uneven)
    expect(validAreaPaint(painted.areaPaint)).toBe(true)
    expect(areaColorAt(painted,{x:0,y:0})).toBeUndefined()
    expect(areaColorAt(painted,{x:.349,y:0})?.color).toBe('magma')
    expect(g.analyzeDoc(painted).cores).toHaveLength(0)
  })
})
