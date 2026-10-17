import Decimal from 'break_eternity.js'
import { describe,it,expect } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { editPaint } from '../src/core/paint/edit'
import { measurePaint } from '../src/core/paint/geometry'
import { paintAt } from '../src/core/paint/profile'
import type { PaintContext } from '../src/core/paint/types'
import { serialize } from '../src/core/save/save'
import { addShape,transformShapes } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { xfReflect,xfRotate } from '../src/core/sigil/xf'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
const ctx:PaintContext={version:1,grade:1,budget:8,colors:['fire'],laws:['core'],levels:{}}
describe('shared coloring transactions and versioned compatibility',()=>{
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
 it('reports a real next-level economic delta from the existing worker without changing the live wallet or geometric score',()=>{
  const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research.push('r.sub.curve','r.sub.resonance','r.cycloid');g.invalidate()
  g.state.res.stardust=g.starCost('s.paintDust.entry');expect(g.lightStar('s.paintDust.entry')).toBe(true);g.invalidate()
  g.state.res.stardust=new Decimal(0)
  const doc=editPaint(addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc,['s1'],ctx,{color:'fire'}),snapshot=serialize(g.state),worker=new EconomicPreviewEngine()
  const before=worker.evaluate({seq:1,snapshot,doc}).economy
  const result=worker.evaluate({seq:2,doc,refine:'s.paintDust.refine1'})
  expect(result.marginal).toBeDefined();expect(Number(result.marginal!.after)/Number(result.marginal!.before)).toBeCloseTo(1.3/1.15)
  expect(serialize(g.state)).toBe(snapshot)
  expect(worker.evaluate({seq:3,doc}).economy).toEqual(before)
 })
})
