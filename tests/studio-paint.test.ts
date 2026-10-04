import { readFileSync } from 'node:fs'
import { describe,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesign,serialize } from '../src/core/save/save'
import { studioGeometries, studioPaintPlan } from '../src/ui/sigil/StudioPaint'
import { cloneDoc, shareDoc } from '../src/core/sigil/ops'
import { curvesPath,STUDIO_RAY_FADE } from '../src/ui/sigil/render'
import { ELEMENTS, type ShapeDef, type ShapeGeom } from '../src/core/sigil/types'

describe('isolated ordinary studio painting',()=>{
  const input=importDesign(readFileSync(new URL('./fixtures/center-zoom-code.txt',import.meta.url),'utf8'))
  const game=new Game(),id=game.createDesign(input.name,input.doc),analysis=game.analysisFor(id)!
  const geoms=input.doc.shapes.map(s=>({s,g:R.primitives.must(s.prim).geom(s.p)}))
  const colors=Object.fromEntries(['gold','ley',...ELEMENTS].map(k=>[k,k==='ley'?'#88cabc':'#e8c47a']))
  it('rebuilds only changed shape geometry during a drag and reuses the original geometry on undo',()=>{
    const cache=new WeakMap<ShapeDef,ShapeGeom>(),before=studioGeometries(input.doc.shapes,cache)
    const edited=cloneDoc(input.doc),shape=edited.shapes[0]
    shape.p[Object.keys(shape.p)[0]]+=.01
    const next=shareDoc(input.doc,edited),compute=vi.spyOn(R.primitives.must(shape.prim),'geom')
    try {
      const after=studioGeometries(next.shapes,cache)
      expect(compute).toHaveBeenCalledTimes(1)
      expect(after[0].g).not.toBe(before[0].g)
      expect(after.slice(1).every((item,i)=>item.g===before[i+1].g)).toBe(true)
      expect(studioGeometries(input.doc.shapes,cache).map(x=>x.g)).toEqual(before.map(x=>x.g))
      expect(compute).toHaveBeenCalledTimes(1)
    } finally {compute.mockRestore()}
  })
  it('packs all original paths and core fills without touching simulation or save data',()=>{
    const before=serialize(game.state),plan=studioPaintPlan(geoms,analysis,STUDIO_RAY_FADE,colors)
    const strokes=plan.definitions[0].paths.filter(p=>!p.fill)
    expect(strokes.map(p=>p.d)).toEqual(geoms.map(x=>curvesPath(x.g.curves)))
    expect(strokes.filter(p=>p.fade)).toHaveLength(24)
    expect(plan.roots).toHaveLength(1)
    expect(plan.definitions[0].children).toEqual([])
    expect(serialize(game.state)).toBe(before)
  })
  it('keeps a small direct overlay out of the bitmap while painting large selections in the worker',()=>{
    const sid=geoms[0].s.id, selected=new Set([sid])
    const overlay=studioPaintPlan(geoms,analysis,STUDIO_RAY_FADE,colors,new Set(),false,selected,selected)
    expect(overlay.definitions[0].paths.filter(p=>!p.fill)[0].opacity).toBe(0)
    const all=new Set(geoms.map(x=>x.s.id))
    const large=studioPaintPlan(geoms,analysis,STUDIO_RAY_FADE,colors,new Set(),false,all)
    expect(large.definitions[0].paths.filter(p=>!p.fill).every(p=>p.ink===colors.ley&&p.opacity===1&&p.width===1.6)).toBe(true)
  })
  it('preserves guide dash and zero simulation coupling',()=>{
    const guide=[{...geoms[0],s:{...geoms[0].s,guide:true}}]
    const p=studioPaintPlan(guide,analysis,STUDIO_RAY_FADE,colors).definitions[0].paths.at(-1)!
    expect(p.dash).toEqual([3,5]);expect(p.opacity).toBe(.4);expect(p.ink).toBe(colors.ley)
  })
})
