import { describe,expect,it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { AreaOverlay } from '../src/ui/sigil/AreaOverlay'
import { SigilVector, packNestedPaint, setDesignLookup } from '../src/ui/sigil/render'
import { buildNestedDrawing } from '../src/ui/sigil/nested'
import { areaColorAt, faceAt, fillArea, paintFaces, regionFill } from '../src/core/paint/areas'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { runCommand } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'
import { EXAMPLE_PAINT } from '../src/ui/codex/referenceExamples'
const fill=(doc:SigilDoc,x:number,y:number,color?:'fire'|'water',strength=1)=>{const g=paintFaces(doc);return fillArea(doc,regionFill(g,faceAt(g,{x,y})!),color,strength)}

describe('region color presentation and console',()=>{
 it('renders real circle arcs and transparent clearing in vector thumbnails',()=>{
  let d=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.7}).doc;d=fill(d,0,0,'fire')
  d=addShape(d,'circle',{cx:0,cy:0,r:.2}).doc;d=fill(d,0,0)
  const markup=renderToStaticMarkup(<SigilVector doc={d}/>)
  expect(markup).toContain('data-area-overlay');expect(markup).toContain('A0.7,0.7');expect(markup).toContain('<mask')
  expect(areaColorAt(d,{x:0,y:0})).toBeUndefined();expect(areaColorAt(d,{x:.4,y:0})?.color).toBe('fire')
 })
 it('uses a complete drawing extent for clear masks, including distant painted objects',()=>{
  let d=addShape(emptyDoc(),'circle',{cx:10,cy:0,r:.5}).doc;d=fill(d,10,0,'fire')
  d=addShape(d,'circle',{cx:0,cy:0,r:.2}).doc;d=fill(d,0,0,'water');d=fill(d,0,0)
  const markup=renderToStaticMarkup(<AreaOverlay doc={d}/>)
  expect(markup).toContain('x="-12.5"');expect(markup).toContain('width="25"')
  expect(areaColorAt(d,{x:10,y:0})?.color).toBe('fire')
 })
 it('replaces a strong fill with a weak fill instead of blending old colors into it',()=>{
  let d=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.7}).doc;d=fill(d,0,0,'fire')
  d=addShape(d,'circle',{cx:0,cy:0,r:.3}).doc;d=fill(d,0,0,'water',.25)
  const markup=renderToStaticMarkup(<AreaOverlay doc={d}/>)
  expect(markup).toContain('fill-opacity="0.25"');expect(markup).toContain('<mask')
  expect(areaColorAt(d,{x:0,y:0})).toEqual({color:'water',strength:.25})
 })
 it('retains colors and opacity in both nested SVG definitions and worker scenes',()=>{
  const leaf=fill(addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.7}).doc,0,0,'fire',.4)
  const parent=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.4,did:1,rot:.5}).doc,lookup=(id:string)=>id==='d1'?leaf:undefined
  setDesignLookup(lookup)
  try {
   const vector=renderToStaticMarkup(<SigilVector doc={parent}/>),plan=packNestedPaint(buildNestedDrawing(parent.shapes,lookup))
   expect(vector).toContain('data-area-overlay');expect(vector).toContain('fill-opacity="0.4"')
   expect(plan.definitions[0].areas?.[0]).toMatchObject({color:'#E48B62',opacity:.4})
  }finally{setDesignLookup(()=>undefined)}
 })
 it('allows pre-graduation console fills and stroke edits while retaining explicit failure reasons',()=>{
  const env={doc:addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.5}).doc,selection:['s1'],unlocked:()=>true,num:tryEvaluate,paint:EXAMPLE_PAINT}
  const fill=runCommand('fill x=0 y=0 color=water',env)
  expect(fill.ok).toBe(true);expect(areaColorAt(fill.doc!,{x:0,y:0})?.color).toBe('water')
  expect(runCommand('paint #1 fire from=0 to=0.25',env).ok).toBe(true)
  const outside=runCommand('fill x=2 y=2 color=fire',env);expect(outside.ok).toBe(false);expect(outside.message?.key).toBe('paint.editor.open')
  expect(runCommand('paint #1 fire from=0.5 to=0.2',env).ok).toBe(false)
 })
 it('keeps both drawing commands locked before Coloring Principles',()=>{
  const env={doc:addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.5}).doc,selection:['s1'],unlocked:()=>true,num:tryEvaluate}
  for(const script of ['fill x=0 y=0 color=fire','paint #1 fire']){
   const result=runCommand(script,env)
   expect(result.ok).toBe(false);expect(result.doc).toBeUndefined()
   expect(result.message?.key).toBe('paint.editor.studyRequired')
  }
 })
})
