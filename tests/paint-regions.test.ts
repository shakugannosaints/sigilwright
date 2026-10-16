import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game,designP } from '../src/core/economy/game'
import Decimal from 'break_eternity.js'
import { applyReset } from '../src/core/economy/reset'
import { exportSave,importSave } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { addShape,deleteShapes,geometryDoc,transformShapes } from '../src/core/sigil/ops'
import { emptyDoc,type ElementId,type SigilDoc } from '../src/core/sigil/types'
import { xfRotate,xfReflect } from '../src/core/sigil/xf'
import { faceAt,fillArea,paintFaces,regionFill } from '../src/core/paint/areas'
import { editStroke } from '../src/core/paint/drawing'
import { areaCoverage } from '../src/core/paint/area-coverage'
import { paintContext, PLANAR_PAINT_STAGES } from '../src/core/paint/progression'
import { exampleDrawing,referenceExamples } from '../src/ui/codex/referenceExamples'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { EconomicSigils } from '../src/core/sigil/economy'

const fill=(doc:SigilDoc,x:number,y:number,color?:ElementId,strength=1)=>{const g=paintFaces(doc),r=faceAt(g,{x,y})!;expect(r).toBeDefined();return fillArea(doc,regionFill(g,r),color,strength)}
const triangle=()=>addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc
function game(ward=2){
  const g=new Game();g.state.ward=ward
  g.state.research=['r.square','r.hex','r.segment','r.fusion','r.coating.entry','r.coating.color.earth','r.coating.color.water','r.coating.color.wind','r.coating.color.magma','r.coating.law.fusionRegion','r.coating.law.boundary','r.coating.capacity']
  // Isolate geometric coverage from quota dilution. The campaign test below
  // pays actual staged budgets and checks their independent growth.
  g.state.researchLv['r.coating.capacity']=5
  for(const id of ['core.square','core.hex','core.spokes','dv.confluence'])g.state.rules[id]='mastered'
  g.invalidate();return g
}
const example=(id:string)=>exampleDrawing(referenceExamples().find(e=>e.id===id)!).doc

describe('planar area and boundary coloring',()=>{
  it('retains purchased planar rights through graduation without granting spatial rights',()=>{
    const g=game(1);expect(paintContext(g.state)?.mode).toBe('planar');expect(paintContext(g.state,3)).toBeUndefined()
    const doc=fill(triangle(),0,0,'fire'),before=g.economicForDoc(doc)!.output.fire
    g.state.flags.ending=1;g.invalidate()
    expect(g.economicForDoc(doc)!.output.fire.toString()).toBe(before.toString())
    expect(paintContext(g.state,3)?.laws).not.toContain('coreRegion')
  })
  it('strengthens matching actual sources and keeps geometry, quality and unpainted production unchanged',()=>{
    const g=game(),raw=triangle(),red=fill(raw,0,0,'fire'),blue=fill(raw,0,0,'water'),base=g.economicForDoc(raw)!.output.fire
    expect(g.economicForDoc(red)!.output.fire.div(base).toNumber()).toBeCloseTo(1.15)
    expect(g.economicForDoc(blue)!.output.fire.eq(base)).toBe(true)
    expect(g.economicForDoc(blue)!.output.water.eq(0)).toBe(true)
    expect(designP(g.analyzeDoc(red))).toBe(designP(g.analyzeDoc(raw)))
    expect(geometryDoc(red)).toEqual(geometryDoc(raw))
    g.state.research=g.state.research.filter(id=>id!=='r.coating.entry');g.invalidate()
    expect(g.economicForDoc(red)!.output.fire.eq(base)).toBe(true)
  })
  it('integrates partial coverage and strength without multiplying repeated paint records',()=>{
    const g=game(),raw=addShape(triangle(),'segment',{x1:-.4,y1:0,x2:.4,y2:0}).doc
    const red=fill(raw,0,.05,'fire'),again=fill(red,0,.05,'fire'),weak=fill(raw,0,.05,'fire',.5)
    const base=g.economicForDoc(raw)!.output.fire
    expect(g.economicForDoc(again)!.output.fire.eq(g.economicForDoc(red)!.output.fire)).toBe(true)
    const score=g.economicForDoc(red)!.paint!.lines.find(l=>l.law==='coreRegion')!.score
    const weaker=g.economicForDoc(weak)!.paint!.lines.find(l=>l.law==='coreRegion')!.score
    expect(score).toBeGreaterThan(0);expect(score).toBeLessThan(1);expect(weaker/score).toBeCloseTo(.25)
    expect(g.economicForDoc(red)!.output.fire.gt(base)).toBe(true)
    expect(areaCoverage(again).used).toBeCloseTo(areaCoverage(red).used)
  })
  it('adds a product-area bonus only to a genuinely eligible confluence',()=>{
    const g=game(),doc=example('paint-fusionRegion'),plain={...doc,areaPaint:undefined}
    const base=g.economicForDoc(plain)!,colored=g.economicForDoc(doc)!
    expect(base.output.magma.gt(0)).toBe(true)
    expect(colored.output.magma.div(base.output.magma).toNumber()).toBeCloseTo(1.15)
    expect(colored.output.fire.eq(base.output.fire)).toBe(true);expect(colored.output.earth.eq(base.output.earth)).toBe(true)
    const invalid=deleteShapes(doc,[doc.shapes[3].id])
    expect(g.economicForDoc(invalid)!.output.magma.eq(0)).toBe(true)
  })
  it('reads the two input-facing boundary arcs, including the wrap across zero',()=>{
    const g=game(),doc=example('paint-boundary'),result=g.economicForDoc(doc)!
    expect(result.paint!.lines.find(l=>l.law==='boundary'&&l.element==='magma')!.score).toBeCloseTo(1)
    const plain={...doc,areaPaint:undefined,shapes:doc.shapes.map(s=>({...s,paint:undefined}))}
    expect(result.output.magma.div(g.economicForDoc(plain)!.output.magma).toNumber()).toBeCloseTo(1.25)
    const half=editStroke(doc,[doc.shapes[1].id],[{from:0,to:1}],undefined)
    expect(g.economicForDoc(half)!.paint!.lines.find(l=>l.law==='boundary'&&l.element==='magma')!.score).toBeCloseTo(.25)
  })
  it('withdraws source coloring when both sides of a closed core lose color separation',()=>{
    const g=game();let doc=addShape(triangle(),'circle',{cx:0,cy:0,r:.45}).doc
    doc=fill(doc,0,0,'fire');doc=editStroke(doc,[doc.shapes[0].id],[{from:0,to:1}],'fire')
    const before=g.economicForDoc(doc)!
    doc=fill(doc,.4,0,'fire')
    const after=g.economicForDoc(doc)!
    expect(after.paint!.lines.some(l=>l.law==='boundary'&&l.gain>0)).toBe(false)
    expect(after.output.fire.lt(before.output.fire)).toBe(true)
    expect(after.paint!.used).toBeCloseTo(0)
  })
  it('preserves colors after deleting a divider but never treats the frozen seam as a boundary',()=>{
    const g=game();let doc=addShape(triangle(),'segment',{x1:-.4,y1:0,x2:.4,y2:0}).doc
    doc=fill(doc,0,.05,'fire');doc=fill(doc,0,-.05,'water')
    const before=g.economicForDoc(doc)!.paint!.lines.find(l=>l.law==='coreRegion')!.score
    const removed=deleteShapes(doc,[doc.shapes[1].id]),after=g.economicForDoc(removed)!.paint!
    expect(after.lines.find(l=>l.law==='coreRegion')!.score).toBeCloseTo(before)
    expect(after.lines.filter(l=>l.law==='boundary').every(l=>l.score===0)).toBe(true)
  })
  it('is invariant under rotations and reflections of the whole construction',()=>{
    const g=game(),doc=example('paint-boundary'),base=g.economicForDoc(doc)!.output.magma
    for(const xf of [xfRotate(.73),xfReflect(.21)]){
      const moved=transformShapes(doc,doc.shapes.map(s=>s.id),xf)
      expect(g.economicForDoc(moved)!.output.magma.div(base).toNumber()).toBeCloseTo(1,7)
    }
  })
  it('measures visible appearance separately from effective law cost and ignores erased layers',()=>{
    const g=game(),raw=triangle();let doc=fill(raw,0,0,'fire');doc=fill(doc,.8,0,'fire')
    expect(areaCoverage(doc).used).toBeCloseTo(8)
    doc=editStroke(doc,[doc.shapes[0].id],[{from:0,to:1}],'fire')
    const result=g.economicForDoc(doc)!
    expect(result.paint!.used).toBeCloseTo(0);expect(result.paint!.dilution).toBe(1)
    expect(result.output.fire.eq(g.economicForDoc(raw)!.output.fire)).toBe(true)
    const cleared=fill(fill(doc,0,0),.8,0)
    expect(areaCoverage(cleared).used).toBeCloseTo(0)
  })
  it('supports Wind through the filled sectors on both sides of actual spokes',()=>{
    const g=game();let doc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.5}).doc
    for(const angle of [0,2*Math.PI/3,4*Math.PI/3])doc=addShape(doc,'segment',{x1:0,y1:0,x2:.5*Math.cos(angle),y2:.5*Math.sin(angle)}).doc
    const base=g.economicForDoc(doc)!.output.wind
    for(const [x,y]of [[.2,.2],[-.3,0],[.2,-.2]])doc=fill(doc,x,y,'wind')
    expect(base.gt(0)).toBe(true);expect(g.economicForDoc(doc)!.output.wind.div(base).toNumber()).toBeCloseTo(1.15)
  })
  it('shares one quota across parallel children and paints each source only once',()=>{
    const g=game(3);g.state.research.push('r.sub');g.state.rules['core.sub']='mastered';g.invalidate()
    const child=fill(triangle(),0,0,'fire'),id=g.createDesign('Source',child)
    let parent=emptyDoc()
    for(const x of [-.4,.4])parent=addShape(parent,'sub',{cx:x,cy:0,r:.3,rot:0,did:Number(id.slice(1))}).doc
    const plain=g.economicForDoc(parent)!,colored=editStroke(fill(parent,0,.7,'water'),['$boundary'],[{from:0,to:1}],'water'),result=g.economicForDoc(colored)!
    expect(result.paint!.used).toBe(8);expect(result.paint!.dilution).toBe(1)
    expect(result.output.fire.eq(plain.output.fire)).toBe(true)
    expect(Object.keys(result.paint!.source).filter(id=>id.includes('/'))).toHaveLength(2)
  })
  it('includes transported child confluence bonuses in the parent analysis summary',()=>{
    const g=game(3);g.state.research.push('r.sub');g.state.rules['core.sub']='mastered';g.invalidate()
    const child=example('paint-boundary'),id=g.createDesign('Colored confluence',child)
    const parent=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.4,rot:0,did:Number(id.slice(1))}).doc
    const result=g.economicForDoc(parent)!
    expect(result.output.magma.gt(0)).toBe(true)
    expect(Object.values(result.paint!.fusion)).toHaveLength(1)
    expect(Object.values(result.paint!.fusion)[0]).toBeCloseTo(1.25)
    expect(result.paint!.lines).toHaveLength(g.economicForDoc(child)!.paint!.lines.length)
  })
  it('shares one functional charge through finite self-reference without multiplying the same dye bonus',()=>{
    const g=game(4);g.state.research.push('r.sub','r.sub.cycle');g.state.rules['core.sub']='mastered';g.invalidate()
    const local=fill(triangle(),0,0,'fire'),doc=addShape(local,'sub',{cx:.55,cy:0,r:.25,rot:0,did:1}).doc
    const depth=4,docs={d1:{doc}},painted=new EconomicSigils(docs,g.ctx(),depth,true,g.subTransfer()).evaluate('d1')!
    const plain=new EconomicSigils(docs,{...g.ctx(),paint:undefined},depth,true,g.subTransfer()).evaluate('d1')!
    expect(painted.economy.paint!.used).toBe(8)
    expect(Object.keys(painted.economy.paint!.source)).toHaveLength(depth+1)
    expect(painted.economy.output.fire.div(plain.economy.output.fire).toNumber()).toBeCloseTo(1.15)
  })
  it('retains base production when area integration exceeds its bounded geometry budget',()=>{
    const g=game(),raw=triangle();let doc=fill(raw,0,0,'fire')
    for(let i=0;i<1601;i++)doc=addShape(doc,'circle',{cx:3+i*.05,cy:0,r:.01}).doc
    const result=g.economicForDoc(doc)!
    expect(result.paint!.regionsComplete).toBe(false)
    expect(result.output.fire.eq(g.economicForDoc({...doc,areaPaint:undefined})!.output.fire)).toBe(true)
    expect(result.total.gt(0)).toBe(true)
  })
})

describe('coloring throughout the planar campaign',()=>{
  it('prices the entry from the current undiscounted geometry bill rather than a historic base',()=>{
    const g=new Game(),spiral=g.researchCost('r.spiral'),entry=g.researchCost('r.coating.entry')
    for(const [e,amount]of Object.entries(spiral))expect(entry[e].eq(amount.mul(.5))).toBe(true)
  })
  it('keeps planar studies in distinct cells of the ordinary research tree',()=>{
    const studies=R.research.all().filter(r=>!r.retired&&!r.campaign)
    for(const r of studies.filter(r=>r.id.startsWith('r.coating.'))){
      const overlapping=studies.filter(other=>other!==r&&other.branch===r.branch&&other.col===r.col&&other.row===r.row)
      expect(overlapping.map(r=>r.id),r.id).toEqual([])
    }
  })
  it('pays fixed bills at every legal stage and verifies the resulting source, confluence and throughput gains',()=>{
    const g=new Game(),sources:number[]=[],products:number[]=[],throughput:number[]=[]
    for(let stage=1;stage<=6;stage++){
      const ward=[4,5,5,5,6,6][stage-1]
      g.state.ward=ward
      const future=new Set<string>(PLANAR_PAINT_STAGES.slice(stage))
      for(const r of R.research.all())if(!r.id.startsWith('r.coating.')&&!r.campaign&&!r.retired&&(r.tier??1)<=ward&&!future.has(r.id)&&!g.state.research.includes(r.id))g.state.research.push(r.id)
      for(const r of R.rules.all())if(!r.id.startsWith('paint.')&&(r.tier??1)<=ward)g.state.rules[r.id]='mastered'
      for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e500')
      g.invalidate()
      for(let pass=0;pass<14;pass++)for(const r of R.research.all())if(r.id.startsWith('r.coating.')&&!r.campaign&&g.researchReady(r.id))expect(g.research(r.id),r.id).toBe(true)
      expect(g.researchLevel('r.coating.capacity')).toBe(stage-1)
      expect(g.researchLevel('r.coating.refine.coreRegion')).toBe(stage*2)
      const raw=triangle(),filled=fill(raw,0,0,'fire')
      sources.push(g.economicForDoc(filled)!.output.fire.div(g.economicForDoc(raw)!.output.fire).toNumber())
      if(stage>=2){
        const doc=example('paint-boundary'),plain={...doc,areaPaint:undefined,shapes:doc.shapes.map(s=>({...s,paint:undefined}))}
        products.push(g.economicForDoc(doc)!.output.magma.div(g.economicForDoc(plain)!.output.magma).toNumber())
        if(stage>=4)throughput.push(g.economicForDoc(example('paint-ampCapacity'))!.paint!.amplifier!.capacity)
      }
      expect(g.state.flags.ending).not.toBe(1)
    }
    expect(sources.map(n=>Number(n.toFixed(4)))).toEqual([1.45,1.75,2.05,2.35,2.65,2.95])
    expect(products.map(n=>Number(n.toFixed(4)))).toEqual([1.2333,1.475,1.55,1.625,1.7])
    expect(throughput).toEqual([10,12,14])
    expect(g.economicForDoc(example('paint-ampFollow'))!.paint!.amplifier!.follow).toBeCloseTo(1.3)
  })
  it('preserves paid levels and colored works through saves, all resets, and graduation',()=>{
    const g=game(3);g.state.research.push('r.coating.refine.coreRegion');g.state.researchLv['r.coating.refine.coreRegion']=12
    g.state.rules['paint.coreRegion']='unknown';g.invalidate()
    const id=g.createDesign('Retained color',fill(triangle(),0,0,'fire')),loaded=new Game(importSave(exportSave(g.state)))
    expect(loaded.state.rules['paint.coreRegion']).toBe('mastered');expect(loaded.researchLevel('r.coating.refine.coreRegion')).toBe(12)
    for(const layer of ['reforge','ascend','unity'] as const){
      applyReset(loaded.state,loaded.stats,layer);loaded.invalidate()
      expect(loaded.researchLevel('r.coating.refine.coreRegion')).toBe(12)
      expect(loaded.state.designs[id].doc.areaPaint?.fills[0].color).toBe('fire')
      expect(loaded.economicForDesign(id)!.output.fire.gt(0)).toBe(true)
    }
    const before=loaded.economicForDesign(id)!.output.fire
    loaded.state.flags.ending=1;loaded.invalidate()
    expect(loaded.economicForDesign(id)!.output.fire.eq(before)).toBe(true)
  })
  it('retains independent spatial gates, caps and imported-module coloring',()=>{
    const g=game(6);g.state.flags.ending=1
    g.state.research.push('r.coating.capacity','r.coating.refine.core','r.coating.law.symmetry','r.coating.law.ampFollow')
    g.state.researchLv['r.coating.capacity']=5;g.state.researchLv['r.coating.refine.core']=12
    const first=paintContext(g.state,3)!
    expect(first.budget).toBe(8);expect(first.levels.core).toBe(2)
    expect(first.laws).not.toContain('symmetry');expect(first.laws).not.toContain('ampFollow')
    for(const r of R.research.all())if(r.campaign==='dimension')g.state.research.push(r.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered'
    g.invalidate()
    const raw=editStroke(triangle(),['s1'],[{from:0,to:1}],'fire'),filled=fill(raw,0,0,'fire')
    expect(g.economicForDoc(filled)!.output.fire.div(g.economicForDoc(raw)!.output.fire).toNumber()).toBeCloseTo(1,9)
    const ids=[raw,filled].map(doc=>g.createDesign('Spatial input',doc))
    const values=ids.map(id=>{
      const doc=addSpatial(emptySpatialDoc(),'planar',{did:Number(id.slice(1)),scale:.4})
      doc.paint={version:1,bands:[{from:0,to:1,color:'fire',strength:1}]}
      return g.economicForDoc(doc)!
    })
    expect(values[0].total.gt(0)).toBe(true)
    expect(values[1].output.fire.div(values[0].output.fire).toNumber()).toBeCloseTo(1)
    expect(values[1].paint!.lines.some(l=>l.law==='coreRegion')).toBe(false)
  })
})
