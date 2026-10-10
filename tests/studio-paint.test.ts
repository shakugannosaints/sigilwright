import { readFileSync } from 'node:fs'
import { describe,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesign,serialize } from '../src/core/save/save'
import { paintJunctions, studioGeometries, studioPaintPlan } from '../src/ui/sigil/StudioPaint'
import { junctionPaths } from '../src/ui/sigil/tile-plan'
import { cloneDoc, shareDoc } from '../src/core/sigil/ops'
import { curvesPath,STUDIO_RAY_FADE } from '../src/ui/sigil/render'
import { ELEMENTS, type ShapeDef, type ShapeGeom } from '../src/core/sigil/types'
import { paintInterval } from '../src/core/ink/pigment'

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
  it('gives colored direct selections to the SVG overlay once and dims unfocused paint in the worker',()=>{
    const base=geoms.find(x=>x.s.prim==='circle'&&analysis.features.byId.get(x.s.id)?.active)!
    const s=paintInterval(base.s,.1,.3,{fire:2}), painted=[{s,g:base.g}]
    const full=studioPaintPlan(painted,analysis,STUDIO_RAY_FADE,colors).definitions[0].paths.filter(p=>p.ink?.startsWith('rgb('))
    expect(full.length).toBeGreaterThan(0)
    const direct=studioPaintPlan(painted,analysis,STUDIO_RAY_FADE,colors,new Set(),false,new Set([s.id]),new Set([s.id]))
    expect(direct.definitions[0].paths.some(p=>p.ink?.startsWith('rgb('))).toBe(false)
    const dim=studioPaintPlan(painted,analysis,STUDIO_RAY_FADE,colors,new Set(),true).definitions[0].paths.filter(p=>p.ink?.startsWith('rgb('))
    expect(dim.map(p=>p.opacity)).toEqual(full.map(p=>p.opacity!*.28))
  })
  it('keeps exact feature points and only packs marker coordinates once', () => {
    const points = [{ p: { x: .125, y: -.25 }, ids: ['a', 'b'] }, { p: { x: -.25, y: .5 }, ids: ['a', 'b', 'c'] }]
    const packed = paintJunctions(points)
    expect([...packed.xy]).toEqual([.125, -.25, -.25, .5])
    expect([...packed.strong]).toEqual([0, 1])
    expect(paintJunctions(points)).toBe(packed)
    const paths = junctionPaths(packed, { width: 100, height: 100, ox: 50, oy: 50, ppu: 100, dpr: 1 })
    expect(paths[0]).toBe('M61.00,75.00a1.5,1.5 0 1,0 3,0a1.5,1.5 0 1,0 -3,0')
    expect(paths[1]).toBe('M22.80,0.00a2.2,2.2 0 1,0 4.4,0a2.2,2.2 0 1,0 -4.4,0')
    expect(packed.xy[0]).toBe(points[0].p.x)
  })
  it('keeps the strong point at its own location in a dense cell and reveals separate points on zoom', () => {
    const points = Array.from({ length: 2001 }, () => ({ p: { x: 0, y: 0 }, ids: ['a', 'b'] }))
    points.push({ p: { x: .01, y: .01 }, ids: ['a', 'b', 'c'] })
    points.push({ p: { x: 5, y: 5 }, ids: ['a', 'b', 'c'] })
    const packed = paintJunctions(points), view = { width: 100, height: 100, ox: 48, oy: 50, ppu: 100, dpr: 1 }
    const compact = junctionPaths(packed, view)
    expect(compact[0]).toBe('')
    expect(compact[1].startsWith('M46.80,49.00')).toBe(true)
    const zoomed = junctionPaths(packed, { ...view, ppu: 400 })
    expect(zoomed[0].startsWith('M46.50,50.00')).toBe(true)
    expect(zoomed[1].startsWith('M49.80,46.00')).toBe(true)
    expect(points).toHaveLength(2003)
  })
})
