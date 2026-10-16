import { describe,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape,transformShapes } from '../src/core/sigil/ops'
import { emptyDoc,type ElementId,type SigilDoc } from '../src/core/sigil/types'
import { xfReflect,xfRotate,xfScale } from '../src/core/sigil/xf'
import { editStroke,snapStrokeSource,sourceStrokeCuts,strokeAt,strokeSection,strokeSections } from '../src/core/paint/drawing'
import { faceAt,fillArea,paintFaces,regionFill } from '../src/core/paint/areas'
import { exampleDrawing,referenceExamples } from '../src/ui/codex/referenceExamples'
import { deserialize,serialize } from '../src/core/save/save'
import { defaultPaintEditor } from '../src/core/paint/drawing'
import * as fields from '../src/core/paint/field'
import { ringSectionAt,sourceWindow,windowRanges } from '../src/core/paint/ring'

function game(){const g=new Game();g.state.ward=6;g.state.life.precisionBest=.02;for(const r of R.research.all())if(!r.campaign&&(!r.retired||r.id.startsWith('r.coating.'))){g.state.research.push(r.id);if(r.id.startsWith('r.coating.')&&r.levels)g.state.researchLv[r.id]=r.levels}for(const r of R.rules.all())if((r.tier??1)<=6)g.state.rules[r.id]='mastered';g.invalidate();return g}
function orbit(n=4,elements?:ElementId[]){
  let d=emptyDoc()
  for(const r of [.72,.82])d=addShape(d,'circle',{cx:0,cy:0,r}).doc
  for(let i=0;i<n;i++){
    const a=i*Math.PI*2/n,cx=.44*Math.cos(a),cy=.44*Math.sin(a),e=elements?.[i]??'fire'
    d=addShape(d,'circle',{cx,cy,r:.15}).doc
    d=addShape(d,e==='earth'?'square':'tri',{cx,cy,R:.12,rot:a}).doc
    d=editStroke(d,d.shapes.slice(-2).map(s=>s.id),[{from:0,to:1}],e)
  }
  return d
}
function ring(g:Game,doc:SigilDoc,fill=false){
  const a=g.analyzeDoc(doc)
  for(const {core,value}of a.cores)if(core.kind!=='sub'&&value>0){
    const w=sourceWindow(core,{x:0,y:0})!
    if(fill){const t=(w.from+w.to)/2*Math.PI*2,section=ringSectionAt(a,doc,{x:.77*Math.cos(t),y:.77*Math.sin(t)})!;expect(section).toBeDefined();doc=fillArea(doc,section.loops,core.element)}
    else doc=editStroke(doc,['s2'],windowRanges(w).map(([from,to])=>({from,to})),core.element)
  }
  return doc
}
const detail=(g:Game,d:SigilDoc)=>g.economicForDoc(d)!.paint!
const sym=(g:Game,d:SigilDoc)=>detail(g,d).lines.filter(l=>l.law==='symmetry')
const fill=(d:SigilDoc,x:number,y:number,color:ElementId)=>{const f=paintFaces(d);return fillArea(d,regionFill(f,faceAt(f,{x,y})!),color)}

describe('planar color correspondence of complete units and source-positioned rings',()=>{
  it('reserves half of Color Symmetry for each relation and keeps the complete source ceiling',()=>{
    const g=game(),d=orbit(),local=detail(g,d),complete=detail(g,ring(g,d))
    expect(sym(g,d)).toHaveLength(4)
    for(const l of sym(g,d)){expect(l.correspondence!.units).toBeCloseTo(1,9);expect(l.correspondence!.ring).toBe(0);expect(l.score).toBeCloseTo(.5)}
    for(const l of complete.lines.filter(l=>l.law==='symmetry')){expect(l.correspondence!.units).toBeCloseTo(1);expect(l.correspondence!.ring).toBeCloseTo(1);expect(l.score).toBeCloseTo(1)}
    for(const m of Object.values(local.source))expect(m).toBeCloseTo(3.025)
    for(const m of Object.values(complete.source))expect(m).toBeCloseTo(4)
    expect(complete.used).toBeCloseTo(16)
  })
  it('gives arc coloring and segmented annular fills the same complete correspondence',()=>{
    const g=game(),d=orbit(),line=ring(g,d),area=ring(g,d,true)
    const a=detail(g,line),b=detail(g,area)
    expect(a.complete&&b.complete).toBe(true)
    expect(a.regionsComplete&&b.regionsComplete).toBe(true)
    for(const l of sym(g,area))expect(l.correspondence!.ring).toBeCloseTo(1,7)
    for(const [id,value]of Object.entries(b.source))expect(value).toBeCloseTo(a.source[id],7)
    expect(b.used).toBeCloseTo(a.used)
  })
  it('does not replace source positions with a monochrome circle or a solid annulus',()=>{
    const g=game(),d=orbit(),complete=ring(g,d)
    const uniform=editStroke(d,['s2'],[{from:0,to:1}],'fire'),wash=fill(d,.77,0,'fire')
    for(const candidate of [uniform,wash])for(const l of sym(g,candidate))expect(l.correspondence!.ring).toBeLessThan(.2)
    expect(g.economicForDoc(complete)!.output.fire.gt(g.economicForDoc(uniform)!.output.fire)).toBe(true)
    expect(g.economicForDoc(complete)!.output.fire.gt(g.economicForDoc(wash)!.output.fire)).toBe(true)
  })
  it('compares interior fields even when every source circle has exactly the same outline color',()=>{
    const g=game(),d=ring(g,orbit()),changed=fill(d,.44+.13,0,'water')
    expect(sym(g,changed).some(l=>l.correspondence!.units<.99)).toBe(true)
    let consistent=d
    for(let i=0;i<4;i++){const a=i*Math.PI/2;consistent=fill(consistent,.57*Math.cos(a),.57*Math.sin(a),'water')}
    for(const l of sym(g,consistent))expect(l.correspondence!.units).toBeCloseTo(1,7)
  })
  it('preserves complete pattern and ring scores through rotation, reflection and scale',()=>{
    const g=game(),d=ring(g,orbit(),true)
    for(const xf of [xfRotate(.37),xfReflect(.19),xfScale(.6)]){
      const moved=transformShapes(d,d.shapes.map(s=>s.id),xf),lines=sym(g,moved)
      expect(detail(g,moved).complete).toBe(true);expect(lines,JSON.stringify({scale:xf.scale,cores:g.analyzeDoc(moved).cores.map(c=>({id:c.core.id,value:c.value})),paint:detail(g,moved)})).toHaveLength(4)
      for(const l of lines)expect(l.score).toBeCloseTo(1,6)
    }
  })
  it.each([2,3,4,6])('gives %s actual sources the same maximum without an order multiplier',n=>{
    const g=game(),d=ring(g,orbit(n))
    expect(sym(g,d)).toHaveLength(n)
    for(const l of sym(g,d))expect(l.score).toBeCloseTo(1,7)
    expect(detail(g,d).used).toBeCloseTo(16)
  })
  it('keeps alternating elemental glyphs and ring colors in their source roles',()=>{
    const g=game(),d=ring(g,orbit(4,['fire','earth','fire','earth']))
    expect(sym(g,d)).toHaveLength(4)
    for(const l of sym(g,d))expect(l.correspondence!.units).toBeGreaterThan(0)
    const wrong=editStroke(d,['s2'],[{from:0,to:1}],'water')
    expect(sym(g,wrong).every(l=>l.correspondence!.ring===0)).toBe(true)
  })
  it('does not grant unrelated sources the reward from a complete small arrangement',()=>{
    const g=game();let d=ring(g,orbit())
    d=addShape(d,'tri',{cx:0,cy:0,R:.1,rot:0}).doc;d=editStroke(d,[d.shapes.at(-1)!.id],[{from:0,to:1}],'fire')
    const center=detail(g,d).lines.find(l=>l.law==='core'&&l.ids.includes(d.shapes.at(-1)!.id))!
    expect(detail(g,d).source['core:'+center.ids[0]]).toBeCloseTo(2.05)
    expect(sym(g,d).every(l=>!l.ids.includes(center.ids[0]))).toBe(true)
  })
  it('does not let central derived cores obstruct painting an independent outer source group',()=>{
    const g=game();let d=orbit(6)
    for(const rot of [Math.PI/2,-Math.PI/2])d=addShape(d,'tri',{cx:0,cy:0,R:.22,rot}).doc
    expect(g.analyzeDoc(d).cores.some(c=>c.core.kind==='derived')).toBe(true)
    const section=ringSectionAt(g.analyzeDoc(d),d,{x:.77,y:0})!
    expect(section).toBeDefined();expect(section.window.core.center.x).toBeCloseTo(.44)
    expect(ringSectionAt(g.analyzeDoc(d),d,{x:.77*Math.cos(Math.PI/6),y:.77*Math.sin(Math.PI/6)})).toBeUndefined()
    for(let i=0;i<6;i++){const t=i*Math.PI/3,s=ringSectionAt(g.analyzeDoc(d),d,{x:.77*Math.cos(t),y:.77*Math.sin(t)})!;d=fillArea(d,s.loops,'fire')}
    for(const l of sym(g,d))expect(l.correspondence!.ring).toBeCloseTo(1,7)
  })
  it('keeps paint-only sector edges out of source geometry and makes repeated bucket fills idempotent',()=>{
    const g=game(),d=orbit(),area=ring(g,d,true),again=ring(g,area,true)
    expect(area.shapes).toEqual(d.shapes)
    expect(g.analyzeDoc(area).cores.map(c=>c.core.id)).toEqual(g.analyzeDoc(d).cores.map(c=>c.core.id))
    expect(detail(g,area).source).toEqual(detail(g,again).source)
    expect(detail(g,area).used).toBeCloseTo(detail(g,again).used)
  })
  it('does not improve correspondence through coincident rings, split arc profiles or duplicate area layers',()=>{
    const g=game(),d=ring(g,orbit(),true),before=detail(g,d)
    let more=addShape(d,'circle',{cx:0,cy:0,r:.82}).doc
    const fills=d.areaPaint!.fills
    more={...more,areaPaint:{version:1,nextId:1000,fills:[...fills,...fills.map((f,i)=>({...f,id:900+i}))]}}
    more=ring(g,more)
    more={...more,shapes:more.shapes.map(s=>({...s,paint:s.paint?.flatMap(b=>Array.from({length:8},(_,i)=>({...b,from:b.from+(b.to-b.from)*i/8,to:b.from+(b.to-b.from)*(i+1)/8})))}))}
    const after=detail(g,more)
    expect(Object.keys(after.source)).toHaveLength(Object.keys(before.source).length)
    for(const [id,value]of Object.entries(after.source))expect(value).toBeCloseTo(before.source[id],7)
    expect(after.used).toBeCloseTo(before.used,7)
  })
  it('requires ring marks to move when the source group rotates',()=>{
    const g=game(),d=ring(g,orbit()),moved=transformShapes(d,d.shapes.slice(2).map(s=>s.id),xfRotate(.3))
    for(const l of sym(g,moved))expect(l.correspondence!.ring).toBeLessThan(.8)
    expect(g.economicForDoc(moved)!.output.fire.lt(g.economicForDoc(d)!.output.fire)).toBe(true)
  })
  it('snaps physical circle sections to actual source projections without adding geometry',()=>{
    const g=game(),d=orbit(),a=g.analyzeDoc(d),hit=strokeAt(d,{x:.82,y:0},.005)!,cuts=sourceStrokeCuts(a,hit)
    expect(cuts.length).toBeGreaterThanOrEqual(8)
    const range=strokeSection(d,hit,cuts),window=sourceWindow(a.cores[0].core,{x:0,y:0})!
    expect(range[1]-range[0]).toBeLessThan(.15)
    const wrapped=strokeSections(d,hit,cuts)
    expect(wrapped).toHaveLength(2)
    expect(wrapped.reduce((n,[from,to])=>n+to-from,0)).toBeCloseTo(window.to-window.from,8)
    const boundary=windowRanges(window)[0][0],theta=(boundary+.001)*2*Math.PI
    const near=strokeAt(d,{x:.82*Math.cos(theta),y:.82*Math.sin(theta)},.005)!
    expect(snapStrokeSource(a,near,300).t).toBeCloseTo(boundary,9)
    expect(d.shapes).toHaveLength(10)
  })
  it('makes executable arc and filled-ring wiki examples prove the same relation',()=>{
    const g=game()
    for(const id of ['paint-ring','paint-ring-fill']){
      const d=exampleDrawing(referenceExamples().find(e=>e.id===id)!).doc
      expect(detail(g,d).regionsComplete).toBe(true)
      expect(sym(g,d)).toHaveLength(4)
      for(const l of sym(g,d))expect(l.score,id).toBeCloseTo(1,6)
    }
  })
  it('retains the new tool choices through save loading without changing works or research',()=>{
    const g=game(),d=ring(g,orbit(),true),id=g.createDesign('Ring',d)
    g.state.studioDraft={designId:id,name:'Ring',doc:d,editor:{tool:'paint',planarPaint:{...defaultPaintEditor(),fillRange:'band',sourceSnap:false}}}
    const saved=deserialize(serialize(g.state))
    expect(saved.studioDraft!.editor!.planarPaint).toMatchObject({fillRange:'band',sourceSnap:false})
    expect(saved.designs[id].doc).toEqual(d)
    expect(saved.research).toEqual(g.state.research)
  })
  it('retains unpainted base production when the optional pattern overlay cannot finish',()=>{
    const g=game(),d=ring(g,orbit(),true),plain={...d,areaPaint:undefined,shapes:d.shapes.map(s=>({...s,paint:undefined}))},base=g.economicForDoc(plain)!
    const overlay=vi.spyOn(fields,'colorOverlay').mockReturnValue(undefined)
    try{
      const result=g.economicForDoc(d)!
      expect(result.paint!.regionsComplete).toBe(false)
      expect(result.total.gt(0)).toBe(true)
      expect(result.output.fire.div(base.output.fire).toNumber()).toBeCloseTo(1,9)
    }finally{overlay.mockRestore()}
  })
})
