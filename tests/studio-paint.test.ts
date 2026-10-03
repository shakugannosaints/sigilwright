import { readFileSync } from 'node:fs'
import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesign,serialize } from '../src/core/save/save'
import { studioPaintPlan } from '../src/ui/sigil/StudioPaint'
import { curvesPath,STUDIO_RAY_FADE } from '../src/ui/sigil/render'
import { ELEMENTS } from '../src/core/sigil/types'

describe('isolated ordinary studio painting',()=>{
  const input=importDesign(readFileSync(new URL('./fixtures/center-zoom-code.txt',import.meta.url),'utf8'))
  const game=new Game(),id=game.createDesign(input.name,input.doc),analysis=game.analysisFor(id)!
  const geoms=input.doc.shapes.map(s=>({s,g:R.primitives.must(s.prim).geom(s.p)}))
  const colors=Object.fromEntries(['gold','ley',...ELEMENTS].map(k=>[k,k==='ley'?'#88cabc':'#e8c47a']))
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
