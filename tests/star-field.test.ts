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
  expect(starField([...defs].reverse(),sky).sort((a,b)=>a.id.localeCompare(b.id))).toEqual([...field].sort((a,b)=>a.id.localeCompare(b.id)))
 }
 expect(JSON.stringify(defs)).toBe(before)
 expect(starField(defs,'I').filter(s=>s.paint)).toEqual(starField(defs,'V').filter(s=>s.paint))
})

it('keeps every dependency segment clear of unrelated segments and star centres',()=>{
 const cross=(a:{x:number;y:number},b:{x:number;y:number},c:{x:number;y:number})=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
 for(const sky of ['I','II','III','IV','V','crown','paintSeal'] as const){
  const stars=starField(R.stars.all(),sky)
  const edges=stars.flatMap(b=>b.requires.flatMap(id=>{const a=stars.find(s=>s.id===id);return a?[[a,b] as const]:[]}))
  const crossings:string[]=[],blocked:string[]=[]
  for(let i=0;i<stars.length;i++)for(const b of stars.slice(i+1)){
   const a=stars[i]
   expect.soft(Math.hypot(a.x-b.x,a.y-b.y),`${sky}: ${a.id} / ${b.id}`).toBeGreaterThanOrEqual(90)
  }
  for(let i=0;i<edges.length;i++){
   const [a,b]=edges[i]
   for(const [c,d] of edges.slice(i+1)){
    if([a.id,b.id].some(id=>id===c.id||id===d.id))continue
    if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)crossings.push(`${a.id}→${b.id} / ${c.id}→${d.id}`)
   }
   for(const c of stars){
    if(c===a||c===b)continue
    const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.y-a.y)*dy)/(dx*dx+dy*dy)))
    if(Math.hypot(c.x-a.x-t*dx,c.y-a.y-t*dy)<24)blocked.push(`${a.id}→${b.id} / ${c.id}`)
   }
  }
  expect.soft({crossings,blocked},sky).toEqual({crossings:[],blocked:[]})
 }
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
