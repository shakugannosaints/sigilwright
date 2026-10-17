import {expect,it} from 'vitest'
import '../src/content'
import {R} from '../src/core/registry'
import {Game} from '../src/core/economy/game'
import {starField,chartForSky,CHART_PAINT,fieldLink,STAR_FIELD_BOUNDS} from '../src/ui/stars/field'
import {starPitch} from '../src/ui/stars/melody'
import {zoomStarCamera} from '../src/ui/stars/useStarCamera'

it('groups each coloring branch with its currency main constellation without changing economic definitions',()=>{
 const defs=R.stars.all(),before=JSON.stringify(defs),g=new Game()
 for(const sky of ['I','II','III','IV','V','crown','paintSeal'] as const){
  const field=starField(defs,sky),chart=chartForSky(sky)
  expect(field.filter(s=>s.paint).map(s=>s.id)).toEqual(defs.filter(s=>s.sky===CHART_PAINT[chart]).map(s=>s.id))
  expect(field.every(s=>g.starCurrency(s.id)===chart)).toBe(true)
  expect(new Set(field.map(s=>s.id)).size).toBe(field.length)
  if(chart!=='seal')expect(field.some(s=>!s.paint)).toBe(true)
  for(const s of field.filter(s=>s.paint)){expect(s.x).toBe(defs.find(d=>d.id===s.id)!.x);expect(s.y).toBe(defs.find(d=>d.id===s.id)!.y)}
 }
 expect(JSON.stringify(defs)).toBe(before)
 expect(starField(defs,'I').filter(s=>s.paint)).toEqual(starField(defs,'V').filter(s=>s.paint))
})
it('connects actual branch dependencies and extends the horizontal instrument without edge clamping',()=>{
 const field=starField(R.stars.all(),'I'),a=field.find(s=>s.id==='s.paintDust.entry')!,b=field.find(s=>s.id==='s.paintDust.region')!
 expect(fieldLink(a,b)).toBe(`M${a.x} ${a.y}L${b.x} ${b.y}`)
 const ordered=[...field].sort((a,b)=>a.x-b.x).map(s=>starPitch(s.x).hz)
 expect(ordered).toEqual([...ordered].sort((a,b)=>a-b))
 expect(starPitch(-280).hz).toBeLessThan(starPitch(170).hz)
 expect(starPitch(1280).hz).toBeGreaterThan(starPitch(830).hz)
 const edge=zoomStarCamera({x:0,y:0,zoom:1},2,{x:-280,y:-160},STAR_FIELD_BOUNDS)
 expect(edge.x).toBe(-140);expect(edge.y).toBe(-80)
})
