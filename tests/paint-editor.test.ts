import Decimal from 'break_eternity.js'
import { describe,it,expect } from 'vitest'
import '../src/content'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape,transformShapes,sameDoc } from '../src/core/sigil/ops'
import { xfRotate,xfReflect } from '../src/core/sigil/xf'
import { editPaint } from '../src/core/paint/edit'
import { paintAt,validDocumentPaint } from '../src/core/paint/profile'
import { measurePaint } from '../src/core/paint/geometry'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { Game } from '../src/core/economy/game'
import { deserialize,serialize } from '../src/core/save/save'
import { needsChapterMigrationBackup } from '../src/core/save/chapterMigration'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import type { PaintContext } from '../src/core/paint/types'
const ctx:PaintContext={version:1,grade:1,budget:8,colors:['fire'],laws:['core'],levels:{}}
describe('shared coloring transactions and versioned compatibility',()=>{
 it('enforces paid colors and uniforms, applies one immutable multi-selection transaction and clears for free',()=>{
  let d=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.4}).doc;d=addShape(d,'tri',{cx:0,cy:0,R:.4,rot:0}).doc
  expect(()=>editPaint(d,['s1'],undefined,{color:'fire'})).toThrow('coating.locked')
  expect(()=>editPaint(d,['s1'],ctx,{color:'water'})).toThrow('coating.locked')
  const colored=editPaint(d,d.shapes.map(s=>s.id),ctx,{color:'fire',from:.2,to:.5,strength:.8})
  expect(d.shapes.every(s=>s.paint===undefined)).toBe(true);expect(colored.shapes.every(s=>s.paint?.[0].strength===.8)).toBe(true)
  const cleared=editPaint(colored,d.shapes.map(s=>s.id),ctx,{from:0,to:1});expect(measurePaint(cleared).used).toBe(0);expect(sameDoc(d,colored)).toBe(false)
  const sphere=addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.2})
  expect(()=>editPaint(sphere,['v1'],ctx,{color:'fire',from:.2,to:.5})).toThrow('coating.surface')
  expect(validDocumentPaint({...sphere,spatial:{...sphere.spatial,objects:sphere.spatial.objects.map(o=>({...o,paint:[{from:.2,to:.5,color:'fire',strength:1}]}))}})).toBe(false)
 })
 it('transports finite colored arcs through rotation, mirror and undo-compatible document history',()=>{
  const raw=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.4}).doc,id=raw.shapes[0].id,d=editPaint(raw,[id],ctx,{color:'fire',from:0,to:.25})
  const rotated=transformShapes(d,[id],xfRotate(Math.PI/2)),mirror=transformShapes(d,[id],xfReflect(0))
  expect(paintAt(rotated.shapes[0].paint,.3,'fire')).toBe(1);expect(paintAt(rotated.shapes[0].paint,.1,'fire')).toBe(0)
  expect(paintAt(mirror.shapes[0].paint,.9,'fire')).toBe(1);expect(paintAt(mirror.shapes[0].paint,.1,'fire')).toBe(0)
  expect(measurePaint(rotated).used).toBeCloseTo(measurePaint(d).used);expect(measurePaint(mirror).used).toBeCloseTo(measurePaint(d).used)
 })
 it('replaces coincident physical strokes, including reversed subdivisions, instead of retaining the stronger old color',()=>{
  let d=addShape(emptyDoc(),'segment',{x1:-.5,y1:0,x2:.5,y2:0}).doc
  d=addShape(d,'segment',{x1:.5,y1:0,x2:0,y2:0}).doc
  const palette={...ctx,colors:['fire','water'] as const};const c={...palette,colors:[...palette.colors]}
  const red=editPaint(d,['s1'],c,{color:'fire'}),blue=editPaint(red,['s2'],c,{color:'water',strength:.25})
  expect(paintAt(blue.shapes[0].paint,.75,'water')).toBe(.25)
  expect(paintAt(blue.shapes[0].paint,.25,'fire')).toBe(1)
  expect(measurePaint(blue).used).toBeCloseTo(.5+.5*.25)
  const cleared=editPaint(blue,['s2'],c,{})
  expect(measurePaint(cleared).used).toBeCloseTo(.5)
  expect(measurePaint(red).used).toBeCloseTo(1)
 })
 it('transports circular overpainting between opposite spatial normals and keeps the enclosing boundary separately charged',()=>{
  let d=addSpatial(emptySpatialDoc(),'circle',{x:0,y:0,z:0,r:.25})
  d=addSpatial(d,'circle',{x:0,y:0,z:0,r:.25,rx:Math.PI})
  const c={...ctx,colors:['fire','water'] as typeof ctx.colors}
  const red=editPaint(d,['v1'],c,{color:'fire'}),blue=editPaint(red,['v2'],c,{color:'water',from:0,to:.25})
  expect(paintAt(blue.spatial!.objects[0].paint,.9,'water')).toBe(1)
  expect(paintAt(blue.spatial!.objects[0].paint,.1,'fire')).toBe(1)
  const flat=editPaint(addShape(emptyDoc(),'circle',{cx:0,cy:0,r:1}).doc,['s1','$boundary'],ctx,{color:'fire'})
  expect(measurePaint(flat).used).toBeCloseTo(4*Math.PI)
 })
 it('preserves old appearance, current permissions, histories and endings through an idempotent backed-up migration',()=>{
  const g=new Game(),doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc,id=g.createDesign('Original',doc)
  g.state.flags.ending=1;g.state.flags['dimension.ending']=1;g.state.research.push('r.dimension.entry')
  const raw=JSON.parse(serialize(g.state));raw.schema=17;delete raw.flags['fix.coating1']
  expect(needsChapterMigrationBackup(raw)).toBe(true)
  const once=deserialize(JSON.stringify(raw)),twice=deserialize(serialize(once))
  expect(once.designs[id].doc.paint).toBeUndefined();expect(once.research.some(id=>id.startsWith('r.coating.'))).toBe(false)
  expect(twice.designs[id]).toEqual(once.designs[id]);expect(twice.flags['dimension.ending']).toBe(1);expect(needsChapterMigrationBackup(twice)).toBe(false)
 })
 it('reports a real next-level economic delta from the existing worker without changing the live wallet or geometric score',()=>{
  const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.res.stardust=new Decimal(1000);g.lightStar('s.paintDust.entry');g.invalidate()
  g.state.res.stardust=new Decimal(0)
  const doc=editPaint(addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc,['s1'],ctx,{color:'fire'}),snapshot=serialize(g.state),worker=new EconomicPreviewEngine()
  const before=worker.evaluate({seq:1,snapshot,doc}).economy
  const result=worker.evaluate({seq:2,doc,refine:'s.paintDust.refine1'})
  expect(result.marginal).toBeDefined();expect(Number(result.marginal!.after)/Number(result.marginal!.before)).toBeCloseTo(1.3/1.15)
  expect(serialize(g.state)).toBe(snapshot)
  expect(worker.evaluate({seq:3,doc}).economy).toEqual(before)
 })
})
