import { describe,expect,it } from 'vitest'
import '../src/content'
import { dist } from '../src/core/math/vec'
import { areaColorAt, faceAt, fillArea, paintFaces, regionFill, resolveFill, validAreaPaint } from '../src/core/paint/areas'
import { editStroke, replaceDrawingColor, strokeAt, strokeSection, travelRanges, nearestTravel, paintPoints, defaultPaintEditor } from '../src/core/paint/drawing'
import { addShape,applyConstruct,cleanOverlaps,deleteShapes,duplicateShapes,geometryDoc,insertShapes,moveShapes,sameDoc,transformShapes,updateShape } from '../src/core/sigil/ops'
import { emptyDoc,type ElementId,type SigilDoc } from '../src/core/sigil/types'
import { xfReflect,xfRotate,xfScale,xfTranslate } from '../src/core/sigil/xf'
import { exportDesign,importDesign,exportSave,importSave } from '../src/core/save/save'
import { buildDesignPackage,exportDesignPackage,importDesignPackage } from '../src/core/save/designPackage'
import { validDocumentPaint } from '../src/core/paint/profile'
import { Game, designP } from '../src/core/economy/game'

const circle=(d=emptyDoc(),cx=0,cy=0,r=.7)=>addShape(d,'circle',{cx,cy,r}).doc
const split=()=>addShape(circle(),'segment',{x1:-.7,y1:0,x2:.7,y2:0}).doc
function bucket(doc:SigilDoc,x:number,y:number,color?:ElementId){const g=paintFaces(doc),r=faceAt(g,{x,y});expect(r).toBeDefined();return fillArea(doc,regionFill(g,r!),color)}
const color=(d:SigilDoc,x:number,y:number)=>areaColorAt(d,{x,y})?.color

describe('authored planar region colors',()=>{
 it('separately fills real circle intersections and retains the unbounded exterior',()=>{
  let d=circle(circle(emptyDoc(),-.25,0,.5),.25,0,.5)
  d=bucket(d,-.5,0,'fire');d=bucket(d,0,0,'water');d=bucket(d,.5,0,'wind')
  expect(color(d,-.5,0)).toBe('fire');expect(color(d,0,0)).toBe('water');expect(color(d,.5,0)).toBe('wind');expect(color(d,0,.9)).toBeUndefined()
  expect(faceAt(paintFaces(d),{x:2,y:2})).toBeUndefined();expect(validDocumentPaint(d)).toBe(true)
 })
 it('fills annuli while leaving holes and disjoint areas untouched',()=>{
  const d=bucket(circle(circle(),0,0,.25),.5,0,'earth')
  expect(color(d,.5,0)).toBe('earth');expect(color(d,0,0)).toBeUndefined();expect(color(d,.9,0)).toBeUndefined()
 })
 it('inherits color across a newly inserted divider, and recolors or clears one resulting face',()=>{
  const red=bucket(circle(),0,0,'fire'),divided=addShape(red,'segment',{x1:-.7,y1:0,x2:.7,y2:0}).doc
  expect(color(divided,0,.3)).toBe('fire');expect(color(divided,0,-.3)).toBe('fire')
  const blue=bucket(divided,0,.3,'water'),clear=bucket(blue,0,-.3)
  expect(color(clear,0,.3)).toBe('water');expect(color(clear,0,-.3)).toBeUndefined();expect(color(red,0,-.3)).toBe('fire')
 })
 it('retains differently colored patches when a physical separator is removed',()=>{
  let d=bucket(split(),0,.3,'fire');d=bucket(d,0,-.3,'water');d=deleteShapes(d,['s2'])
  expect(d.shapes).toHaveLength(1);expect(color(d,0,.3)).toBe('fire');expect(color(d,0,-.3)).toBe('water')
  expect(paintFaces(d).regions).toHaveLength(2)
 })
 it('follows moved boundaries and freezes a divider at its last position',()=>{
  let d=bucket(split(),0,.3,'fire');d=bucket(d,0,-.3,'water')
  d=updateShape(d,'s2',{x1:-.7,y1:.2,x2:.7,y2:.2})
  expect(color(d,0,.1)).toBe('water');expect(color(d,0,.4)).toBe('fire')
  d=deleteShapes(d,['s2']);expect(color(d,0,.1)).toBe('water');expect(color(d,0,.4)).toBe('fire')
 })
 it('tracks size edits and translation, then removes unsupported orphan fills',()=>{
  const red=bucket(circle(),0,0,'fire'),small=updateShape(red,'s1',{cx:0,cy:0,r:.3})
  expect(color(small,.5,0)).toBeUndefined();expect(color(small,0,0)).toBe('fire')
  const moved=moveShapes(small,['s1'],{x:.4,y:0})
  expect(color(moved,.4,0)).toBe('fire');expect(color(moved,0,0)).toBeUndefined()
  expect(deleteShapes(moved,['s1']).areaPaint?.fills).toEqual([])
 })
 it('carries region and partial stroke colors through rotate, mirror, scale and duplicate',()=>{
  let d=bucket(split(),0,.3,'fire');d=editStroke(d,['s1'],[{from:0,to:.25}],'water')
  const turn=transformShapes(d,['s1','s2'],xfRotate(Math.PI/2)),mirror=transformShapes(d,['s1','s2'],xfReflect(0)),small=transformShapes(d,['s1','s2'],xfScale(.5))
  expect(color(turn,-.3,0)).toBe('fire');expect(color(turn,.3,0)).toBeUndefined()
  expect(color(mirror,0,-.3)).toBe('fire');expect(color(small,0,.2)).toBe('fire');expect(color(small,0,.5)).toBeUndefined()
  const copy=duplicateShapes(d,['s1','s2'],{x:1.5,y:0})
  expect(color(copy.doc,1.5,.3)).toBe('fire');expect(copy.doc.shapes[2].paint).toEqual(d.shapes[0].paint)
  expect(color(d,1.5,.3)).toBeUndefined()
 })
 it('preserves fills when inserting a saved drawing and remaps their supporting shape IDs',()=>{
  const src=bucket(circle(),0,0,'wind'),dest=circle(),insert=insertShapes(dest,src.shapes,xfTranslate({x:2,y:0}),src)
  expect(color(insert.doc,2,0)).toBe('wind');expect(insert.doc.areaPaint?.fills[0].loops.flat().every(e=>e.shape==='s2')).toBe(true)
 })
 it('copies a selected circle with its visible crescent while freezing unselected color dividers',()=>{
  let d=circle(circle(emptyDoc(),-.25,0,.5),.25,0,.5)
  d=bucket(d,-.5,0,'fire');d=bucket(d,0,0,'water');d=bucket(d,.5,0,'wind')
  const copy=duplicateShapes(d,['s1'],{x:2,y:0}).doc
  expect(color(copy,1.5,0)).toBe('fire');expect(color(copy,2,0)).toBe('water');expect(color(copy,2.5,0)).toBeUndefined()
  expect(copy.shapes).toHaveLength(3);expect(validDocumentPaint(copy)).toBe(true)
 })
 it('remaps filled contours when cleaning exact duplicate outlines',()=>{
  const raw=circle(circle()),g=paintFaces(raw),r=faceAt(g,{x:0,y:0})!,loops=regionFill(g,r).map(loop=>loop.map(e=>({...e,shape:'s2'})))
  const painted=fillArea(raw,loops,'fire'),clean=cleanOverlaps(painted).doc
  expect(clean.shapes).toHaveLength(1);expect(color(clean,0,0)).toBe('fire')
 })
 it('keeps initial colors when creating bound rotation and mirror copies',()=>{
  let d=bucket(circle(emptyDoc(),.4,0,.15),.4,0,'fire');d=editStroke(d,['s1'],[{from:0,to:.25}],'water')
  const turned=applyConstruct(d,'s1','rotate',{n:4}).doc,mirrored=applyConstruct(d,'s1','mirror',{axis:Math.PI/2}).doc
  expect(color(turned,0,.4)).toBe('fire');expect(color(mirrored,-.4,0)).toBe('fire')
  expect(turned.shapes[1].paint?.[0]).toMatchObject({color:'water',from:.25,to:.5})
 })
 it('replaces local color in areas, strokes and the ward without touching shared child content',()=>{
  let d=bucket(split(),0,.3,'fire');d=editStroke(d,['s1','$boundary'],[{from:0,to:1}],'fire')
  const child=bucket(circle(),0,0,'fire'),parent=addShape(d,'sub',{cx:0,cy:0,r:.1,rot:0,did:1}).doc,blue=replaceDrawingColor(parent,'fire','water')
  expect(color(blue,0,.3)).toBe('water');expect(blue.paint?.bands[0].color).toBe('water');expect(blue.shapes[0].paint?.[0].color).toBe('water')
  expect(color(child,0,0)).toBe('fire');expect(parent.shapes.at(-1)?.p.did).toBe(1)
 })
 it('keeps fill records valid when topology changes drastically',()=>{
  let d=bucket(addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.7,rot:0}).doc,0,0,'fire')
  d=updateShape(d,'s1',{cx:3,cy:-4,R:.15,rot:2.3})
  expect(validDocumentPaint(d)).toBe(true);expect(color(d,3,-4)).toBe('fire')
  d=addShape(d,'segment',{x1:2.8,y1:-4,x2:3.2,y2:-4}).doc;d=bucket(d,3,-3.98,'water')
  d=updateShape(d,'s2',{x1:0,y1:0,x2:.001,y2:.001});expect(validDocumentPaint(d)).toBe(true)
 })
 it('fills intersecting stars and a closed pair of arcs without new geometric strokes',()=>{
  const star=addShape(emptyDoc(),'star',{cx:0,cy:0,R:.7,n:5,k:2,rot:0}).doc,filled=bucket(star,0,0,'aether')
  expect(color(filled,0,0)).toBe('aether');expect(geometryDoc(filled)).toEqual(geometryDoc(star))
  let arcs=addShape(emptyDoc(),'arc',{x1:-.5,y1:0,x2:.5,y2:0,h:.5}).doc
  arcs=addShape(arcs,'arc',{x1:.5,y1:0,x2:-.5,y2:0,h:.5}).doc
  const colored=bucket(arcs,0,0,'water');expect(color(colored,0,0)).toBe('water');expect(color(colored,.8,0)).toBeUndefined()
 })
 it('leaves actual production and quality unchanged when only area fill changes',()=>{
  const g=new Game();g.state.ward=4;g.state.flags.ending=1;g.state.research.push('r.coating.entry');g.invalidate()
  const raw=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.4,rot:0}).doc,filled=bucket(raw,0,0,'fire')
  expect(designP(g.analyzeDoc(filled))).toBe(designP(g.analyzeDoc(raw)))
  expect(g.economicForDoc(filled)!.output.fire.toString()).toBe(g.economicForDoc(raw)!.output.fire.toString())
 })
 it('saves colored ward-only drawings and retains editing preferences with the working draft',()=>{
  const d=bucket(emptyDoc(),0,0,'wind'),g=new Game(),id=g.createDesign('Colored ward',d)
  g.state.studioDraft={name:'Colored ward',doc:d,designId:id,editor:{tool:'paint',planarPaint:{...defaultPaintEditor(),rangeFrom:.8,rangeTo:.2,mirror:true}}}
  const loaded=importSave(exportSave(g.state))
  expect(color(loaded.designs[id].doc,0,0)).toBe('wind');expect(loaded.studioDraft?.editor?.planarPaint?.rangeFrom).toBe(.8)
 })
 it('round trips drawings, dependency packages and full saves without changing geometric identity',()=>{
  const d=bucket(split(),0,.3,'water'),g=new Game(),id=g.createDesign('Paint',d)
  expect(importDesign(exportDesign('Paint',d)).doc.areaPaint).toEqual(d.areaPaint)
  expect(importSave(exportSave(g.state)).designs[id].doc.areaPaint).toEqual(d.areaPaint)
  const bundle=importDesignPackage(exportDesignPackage(buildDesignPackage(g.state,[id],'Paint','design')))
  expect(bundle.designs[0].doc.areaPaint).toEqual(d.areaPaint)
  expect(sameDoc(d,split())).toBe(false);expect(geometryDoc(d)).toEqual(geometryDoc(split()))
 })
 it('does not accept malformed, excessive or spatial region-paint data',()=>{
  const d=bucket(circle(),0,0,'fire')
  expect(validAreaPaint(d.areaPaint)).toBe(true)
  const bad=structuredClone(d.areaPaint!);bad.fills[0].loops[0][0].curve={t:'circle',c:{x:NaN,y:0},r:1}
  expect(validAreaPaint(bad)).toBe(false);expect(validDocumentPaint({...d,dimension:3})).toBe(false)
  expect(validAreaPaint({...d.areaPaint,fills:Array.from({length:513},(_,i)=>({...d.areaPaint!.fills[0],id:i+1})),nextId:514})).toBe(false)
 })
 it('ignores guides and exposes a reference boundary without expanding its private contents',()=>{
  let d=addShape(circle(),'segment',{x1:-.7,y1:0,x2:.7,y2:0},{guide:true}).doc
  expect(paintFaces(d).regions).toHaveLength(2)
  d=addShape(d,'sub',{cx:0,cy:0,r:.2,rot:0,did:1}).doc
  expect(paintFaces(d).regions).toHaveLength(3)
 })
 it('bounds repeated painting of exactly the same face and leaves snapshots immutable',()=>{
  const original=circle();let d=bucket(original,0,0,'fire')
  for(let i=0;i<20;i++)d=bucket(d,0,0,i%2?'fire':'water')
  expect(d.areaPaint?.fills).toHaveLength(1);expect(original.areaPaint).toBeUndefined()
  expect(resolveFill(d,d.areaPaint!.fills[0]).d).toContain('A0.7,0.7')
 })
})
describe('direct planar stroke tools',()=>{
 it('targets a physical interval between intersections and primitive vertices',()=>{
  const d=split(),hit=strokeAt(d,{x:0,y:0},.02)!,range=strokeSection(d,hit)
  expect(hit.id).toBe('s2');expect(range).toEqual([0,1])
  const r=strokeAt(d,{x:.7,y:0},.02)!,arc=strokeSection(d,r)
  expect(arc[1]-arc[0]).toBeCloseTo(.5)
  const end=strokeAt(d,{x:.7,y:0},.02,new Set(['s2']))!;expect(strokeSection(d,end)).toEqual([0,1])
 })
 it('paints a ward or a reference interface while leaving original docs independent',()=>{
  const d=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.2,rot:0,did:1}).doc
  const hit=strokeAt(d,{x:.2,y:0},.01)!,colored=editStroke(d,[hit.id],[{from:0,to:1}],'earth')
  expect(colored.shapes[0].paint?.[0].color).toBe('earth');expect(d.shapes[0].paint).toBeUndefined()
  expect(editStroke(d,['$boundary'],[{from:0,to:.5}],'water').paint?.bands).toHaveLength(1)
 })
 it('supports forward and reverse travel across the circle seam without filling the opposite arc',()=>{
  expect(nearestTravel(.95,.05,true)).toBeCloseTo(1.05);expect(nearestTravel(.05,.95,true)).toBeCloseTo(-.05)
  expect(travelRanges(.95,1.05)).toEqual([[.95,1],[0,.050000000000000044]])
  expect(travelRanges(.8,-.3)).toEqual([[0,1]])
 })
 it('provides rotated and reflected paint targets around an explicit center without new geometry',()=>{
  const p=paintPoints({x:1,y:0},{...defaultPaintEditor(),rotations:4,mirror:true})
  expect(p).toHaveLength(4);expect(p.some(q=>dist(q,{x:0,y:1})<1e-9)).toBe(true)
 })
})
