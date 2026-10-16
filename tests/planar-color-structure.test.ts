import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape, deleteShapes, transformShapes } from '../src/core/sigil/ops'
import { emptyDoc, type ElementId, type SigilDoc } from '../src/core/sigil/types'
import { xfReflect, xfRotate } from '../src/core/sigil/xf'
import { editStroke } from '../src/core/paint/drawing'
import { faceAt, fillArea, paintFaces, regionFill } from '../src/core/paint/areas'
import { EconomicSigils, settleEconomy } from '../src/core/sigil/economy'
import { exampleDrawing, referenceExamples } from '../src/ui/codex/referenceExamples'
import { appendPaintLines, type PaintResult } from '../src/core/paint/types'
import { planarPaintQuota } from '../src/core/paint/quota'

const fill=(d:SigilDoc,x:number,y:number,e:ElementId)=>{
  const faces=paintFaces(d),face=faceAt(faces,{x,y})!
  expect(face).toBeDefined()
  return fillArea(d,regionFill(faces,face),e,1)
}
const stroke=(d:SigilDoc,id:string,e:ElementId)=>editStroke(d,[id],[{from:0,to:1}],e)
const triangle=()=>addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc
function game(){
  const g=new Game();g.state.ward=6
  for(const r of R.research.all())if(!r.campaign&&(!r.retired||r.id.startsWith('r.coating.'))){g.state.research.push(r.id);if(r.id.startsWith('r.coating.')&&r.levels)g.state.researchLv[r.id]=r.levels}
  for(const r of R.rules.all())if((r.tier??1)<=6)g.state.rules[r.id]='mastered'
  g.invalidate();return g
}
function flower(n:number,center={x:0,y:0}){
  let d=addShape(emptyDoc(),'circle',{cx:center.x,cy:center.y,r:.74}).doc
  for(let i=0;i<n;i++){
    const angle=2*Math.PI*i/n,cx=center.x+.47*Math.cos(angle),cy=center.y+.47*Math.sin(angle)
    d=addShape(d,'circle',{cx,cy,r:.16}).doc
    d=addShape(d,'tri',{cx,cy,R:.13,rot:angle}).doc
    d=stroke(d,d.shapes.at(-2)!.id,'fire')
    d=stroke(d,d.shapes.at(-1)!.id,'fire')
  }
  return d
}
const sourceScores=(g:Game,d:SigilDoc)=>g.economicForDoc(d)!.paint!.lines.filter(l=>l.law==='symmetry').map(l=>l.score)

describe('structural planar coloring without quantity bonuses',()=>{
  it('retains effective budget evidence when a higher-scoring unused alternative truncates detailed rows',()=>{
    const result:PaintResult={version:1,complete:true,used:0,budget:48,dilution:1,lines:[],source:{},fusion:{},quotaScores:{}}
    appendPaintLines(result,Array.from({length:17000},()=>({law:'coreRegion',score:1,gain:0,active:true,reason:'alternative',ids:[]})))
    appendPaintLines(result,[{law:'coreRegion',score:.25,gain:.1,active:true,ids:['effective']}])
    expect(result.linesTruncated).toBe(true)
    expect(planarPaintQuota(result).used).toBe(4)
  })
  it('uses the stronger outline or fill, including unequal refinements, instead of adding both',()=>{
    const g=game(),d=triangle(),line=stroke(d,'s1','fire'),area=fill(d,0,0,'fire'),both=stroke(area,'s1','fire')
    const base=g.economicForDoc(d)!.output.fire
    for(const [core,coreRegion]of [[0,0],[12,12],[12,0],[0,12],[4,9]]){
      g.state.researchLv['r.coating.refine.core']=core;g.state.researchLv['r.coating.refine.coreRegion']=coreRegion;g.invalidate()
      const values=[line,area,both].map(doc=>g.economicForDoc(doc)!)
      expect(values[0].output.fire.div(base).toNumber()).toBeCloseTo(1+.15+.075*core)
      expect(values[1].output.fire.div(base).toNumber()).toBeCloseTo(1+.15+.075*coreRegion)
      expect(values[2].output.fire.div(base).toNumber()).toBeCloseTo(1+.15+.075*Math.max(core,coreRegion))
      for(const v of values)expect(v.paint!.used).toBeCloseTo(8,9)
      expect(values[2].paint!.lines.filter(l=>l.gain>0)).toHaveLength(1)
    }
  })
  it('charges no quota for unrelated colored strokes, locked colors or decorative background fills',()=>{
    const g=game(),source=stroke(triangle(),'s1','fire'),before=g.economicForDoc(source)!
    let d=addShape(source,'segment',{x1:-50,y1:-2,x2:50,y2:-2},{guide:true}).doc
    d=stroke(d,d.shapes.at(-1)!.id,'water');d=fill(d,.8,0,'water')
    d=stroke(d,'$boundary','earth')
    const after=g.economicForDoc(d)!
    expect(after.paint!.used).toBeCloseTo(before.paint!.used,9)
    expect(after.paint!.dilution).toBe(1)
    expect(after.output.fire.div(before.output.fire).toNumber()).toBeCloseTo(1,9)
    expect(g.economicForDoc(fill(triangle(),0,0,'magma'))!.paint!.used).toBe(0)
    g.state.research=g.state.research.filter(id=>id!=='r.coating.color.earth');g.invalidate()
    const square=addShape(emptyDoc(),'square',{cx:0,cy:0,R:.3,rot:0}).doc
    const locked=stroke(square,'s1','earth'),lockedResult=g.economicForDoc(locked)!
    expect(lockedResult.paint!.used).toBe(0)
    expect(lockedResult.output.earth.eq(g.economicForDoc(square)!.output.earth)).toBe(true)
  })
  it('withdraws closed-core coverage when a monochrome wash erases its boundary distinction',()=>{
    const g=game(),d=stroke(fill(triangle(),0,0,'fire'),'s1','fire'),wash=fill(d,.8,0,'fire')
    const before=g.economicForDoc(d)!,after=g.economicForDoc(wash)!
    expect(before.paint!.source['core:s1']).toBeCloseTo(2.05)
    expect(after.paint!.source['core:s1']).toBeCloseTo(1)
    expect(after.paint!.used).toBeCloseTo(0)
    expect(g.economicForDoc(wash)!.paint!.lines.some(l=>l.law==='boundary'&&l.gain>0)).toBe(false)
    const distinct=fill(d,.8,0,'water')
    expect(g.economicForDoc(distinct)!.paint!.source['core:s1']).toBeCloseTo(2.05)
  })
  it('requires the circles used for symmetry and amplifier bands to remain distinguishable from their surroundings',()=>{
    const g=game(),wash=(doc:SigilDoc)=>{
      const faces=paintFaces(doc)
      for(const face of faces.regions)doc=fillArea(doc,regionFill(faces,face),'fire',1)
      return doc
    }
    const orbit=flower(4),flooded=wash(orbit),paint=g.economicForDoc(flooded)!.paint!
    expect(Object.values(paint.source).every(n=>Math.abs(n-1)<1e-9)).toBe(true)
    expect(paint.used).toBeCloseTo(0)
    const sample=exampleDrawing(referenceExamples().find(e=>e.id==='paint-amplifier')!).doc
    expect(g.economicForDoc(sample)!.paint!.amplifier!.capacity).toBe(14)
    expect(g.economicForDoc(wash(sample))!.paint!.amplifier).toEqual({capacity:1,follow:0})
  })
  it('keeps the same geometric fill coverage after subdividing and refilling its physical faces',()=>{
    const g=game(),d=fill(triangle(),0,0,'fire');let divided=d
    for(const y of [-.1,0,.1])divided=addShape(divided,'segment',{x1:-.5,y1:y,x2:.5,y2:y}).doc
    const faces=paintFaces(divided)
    for(const f of faces.regions)if(Math.abs(f.probe.x)<.2&&Math.abs(f.probe.y)<.25)divided=fillArea(divided,regionFill(faces,f),'fire',1)
    const a=g.economicForDoc(d)!,b=g.economicForDoc(divided)!
    const score=(v:typeof a)=>v.paint!.lines.find(l=>l.law==='coreRegion')!.score
    expect(score(b)).toBeCloseTo(score(a),8)
    expect(b.paint!.used).toBeCloseTo(a.paint!.used)
    // Additional genuine geometry may change base production; its dye factor cannot grow.
    for(const gain of Object.values(b.paint!.source))expect(gain).toBeLessThanOrEqual(2.05+1e-9)
  })
  it.each([2,3,4,5,6,8,12])('gives a complete %s-member orbit the same bounded coloring score',n=>{
    const g=game(),d=flower(n),scores=sourceScores(g,d)
    expect(scores).toHaveLength(n)
    // Complete local patterns alone occupy half the law; these rings have no position marks.
    for(const score of scores)expect(score).toBeCloseTo(.5,7)
    expect(g.economicForDoc(d)!.paint!.used).toBeCloseTo(8+8*Math.SQRT1_2)
    for(const gain of Object.values(g.economicForDoc(d)!.paint!.source))expect(gain).toBeLessThanOrEqual(4)
  })
  it('accepts local centers and preserves the score through whole-drawing rotations and reflections',()=>{
    const g=game(),d=flower(5,{x:.08,y:.05}),scores=sourceScores(g,d)
    expect(scores).toHaveLength(5)
    for(const transform of [xfRotate(.57),xfReflect(.31)]){
      const moved=transformShapes(d,d.shapes.map(s=>s.id),transform)
      expect(sourceScores(g,moved)).toHaveLength(5)
      for(const score of sourceScores(g,moved))expect(score).toBeCloseTo(.5,7)
    }
  })
  it('does not skip an unpainted, misoriented or missing member to collect convenient pair rewards',()=>{
    const g=game(),d=flower(4),ring=d.shapes[3].id
    const unpainted=editStroke(d,[ring],[{from:0,to:1}],undefined)
    expect(sourceScores(g,unpainted)).toHaveLength(4)
    expect(sourceScores(g,unpainted).every(n=>n<.5)).toBe(true)
    const turned={...d,shapes:d.shapes.map((s,i)=>i===4?{...s,p:{...s.p,rot:s.p.rot+.2}}:s)}
    expect(sourceScores(g,turned).every(n=>n===0)).toBe(true)
    const missing=deleteShapes(d,[d.shapes[3].id,d.shapes[4].id])
    expect(sourceScores(g,missing).every(n=>n===0)).toBe(true)
  })
  it('matches physical paint phase across every member rather than only total color coverage',()=>{
    const g=game();let d=flower(4)
    for(let i=0;i<4;i++){
      const id=d.shapes[1+i*2].id,from=i/4,to=from+.5
      d=editStroke(d,[id],[{from:0,to:1}],undefined)
      d=editStroke(d,[id],to<=1?[{from,to}]:[{from,to:1},{from:0,to:to-1}],'fire')
    }
    const scores=sourceScores(g,d)
    expect(scores).toHaveLength(4)
    // A consistently repeated semicircle is a complete pattern, not 50% of a uniform circle.
    for(const score of scores)expect(score).toBeCloseTo(.5)
    const id=d.shapes[3].id
    const broken=editStroke(editStroke(d,[id],[{from:0,to:1}],undefined),[id],[{from:0,to:.25},{from:.75,to:1}],'fire')
    expect(sourceScores(g,broken).every(n=>n<.5)).toBe(true)
  })
  it('accepts alternating elemental units but rejects an irregular repeated color sequence',()=>{
    const g=game(),make=(elements:ElementId[])=>{
      let d=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.8}).doc
      for(let i=0;i<4;i++){
        const angle=i*Math.PI/2,cx=.47*Math.cos(angle),cy=.47*Math.sin(angle),e=elements[i]
        d=addShape(d,'circle',{cx,cy,r:.17}).doc
        d=addShape(d,e==='fire'?'tri':'square',{cx,cy,R:.13,rot:angle}).doc
        d=stroke(d,d.shapes.at(-2)!.id,e)
        d=stroke(d,d.shapes.at(-1)!.id,e)
      }
      return d
    }
    const alternating=sourceScores(g,make(['fire','earth','fire','earth']))
    expect(alternating).toHaveLength(4)
    expect(alternating.every(n=>n>0&&n<=1)).toBe(true)
    expect(sourceScores(g,make(['fire','fire','earth','earth']))).toEqual([])
  })
  it('does not add unrelated color fragments to manufacture a full amplifier band',()=>{
    const g=game();let d=emptyDoc()
    for(const r of [.3,.5])d=addShape(d,'circle',{cx:0,cy:0,r}).doc
    for(const id of ['s1','s2']){
      d=editStroke(d,[id],[{from:0,to:.5}],'fire')
      d=editStroke(d,[id],[{from:.5,to:1}],'water')
    }
    const result=g.economicForDoc(d)!.paint!
    expect(result.lines.find(l=>l.law==='ampCapacity')!.score).toBeCloseTo(.25)
    expect(result.amplifier!.capacity).toBeCloseTo(1+13*.25)
    expect(result.used).toBeCloseTo(4)
    const uniform=stroke(stroke(d,'s1','fire'),'s2','fire')
    expect(g.economicForDoc(uniform)!.paint!.amplifier!.capacity).toBe(14)
  })
  it('does not increase coloring through coincident copies, split stroke profiles or more adjacent rings',()=>{
    const g=game(),d=flower(4),before=g.economicForDoc(d)!.paint!
    let copies={...d,shapes:[...d.shapes,...d.shapes.slice(1).map((s,i)=>({...s,id:'copy'+i}))],nextSeq:100}
    copies={...copies,shapes:copies.shapes.map(s=>s.paint?{...s,paint:Array.from({length:32},(_,i)=>({from:i/32,to:(i+1)/32,color:'fire' as const,strength:1}))}:s)}
    const result=g.economicForDoc(copies)!.paint!
    expect(Object.keys(result.source)).toHaveLength(Object.keys(before.source).length)
    for(const [id,value]of Object.entries(result.source))expect(value).toBeCloseTo(before.source[id],9)
    expect(result.used).toBeCloseTo(before.used)
    const sample=exampleDrawing(referenceExamples().find(e=>e.id==='paint-amplifier')!).doc,base=g.economicForDoc(sample)!.paint!
    let rings=sample
    for(let i=0;i<8;i++){rings=addShape(rings,'circle',{cx:0,cy:0,r:.64+i*.04}).doc;rings=stroke(rings,rings.shapes.at(-1)!.id,i%2?'fire':'water')}
    const more=g.economicForDoc(rings)!.paint!
    expect(more.amplifier).toEqual(base.amplifier);expect(more.used).toBe(base.used)
  })
  it('shares one functional charge through parallel and finite self references',()=>{
    const g=game(),leaf=stroke(triangle(),'s1','fire'),id=g.createDesign('Leaf',leaf)
    let d=emptyDoc()
    for(const x of [-.4,0,.4])d=addShape(d,'sub',{cx:x,cy:0,r:.2,rot:0,did:Number(id.slice(1))}).doc
    expect(g.economicForDoc(d)!.paint!.used).toBeCloseTo(8)
    const baseline=new EconomicSigils(g.state.designs,{...g.ctx(),paint:undefined},6,true,g.subTransfer()).evaluate('draft',d)!
    expect(g.economicForDoc(d)!.output.fire.div(baseline.economy.output.fire).toNumber()).toBeCloseTo(2.05)
    const self=addShape(leaf,'sub',{cx:.55,cy:0,r:.2,rot:0,did:1}).doc
    for(const depth of [1,3,6]){
      const docs={d1:{doc:self}},a=new EconomicSigils(docs,g.ctx(),depth,true,g.subTransfer()).evaluate('d1')!,b=new EconomicSigils(docs,{...g.ctx(),paint:undefined},depth,true,g.subTransfer()).evaluate('d1')!
      expect(a.economy.paint!.used).toBeCloseTo(8)
      expect(a.economy.output.fire.div(b.economy.output.fire).toNumber()).toBeCloseTo(2.05)
    }
  })
  it('dilutes simultaneous functional laws once and keeps direct, saved and worker settlement consistent',()=>{
    const g=game(),d=flower(4),context={...g.ctx(),paint:{...g.ctx().paint!,budget:8}}
    const a=g.analyzeDoc(d),direct=settleEconomy(a,context,undefined,true,undefined,d).economy
    const engine=new EconomicSigils({d1:{doc:d}},context,6,true,g.subTransfer()),saved=engine.evaluate('d1')!.economy
    expect(saved.paint!.used).toBeCloseTo(8+8*Math.SQRT1_2);expect(saved.paint!.dilution).toBeCloseTo(2-Math.SQRT2)
    expect(direct.total.div(saved.total).toNumber()).toBeCloseTo(1)
    expect(direct.paint!.usage).toEqual(saved.paint!.usage)
    expect(Object.values(saved.paint!.source).every(n=>Math.abs(n-1.694870144)<1e-7)).toBe(true)
  })
})
