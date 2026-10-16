import type { Params } from '../sigil/types'
export interface V3 {x:number;y:number;z:number}
export const CONTACT_EPS = 1e-8
export const v3 = (x=0,y=0,z=0):V3 => ({x,y,z})
export const add3=(a:V3,b:V3):V3=>v3(a.x+b.x,a.y+b.y,a.z+b.z)
export const sub3=(a:V3,b:V3):V3=>v3(a.x-b.x,a.y-b.y,a.z-b.z)
export const scale3=(a:V3,k:number):V3=>v3(a.x*k,a.y*k,a.z*k)
export const dot3=(a:V3,b:V3)=>a.x*b.x+a.y*b.y+a.z*b.z
export const cross3=(a:V3,b:V3):V3=>v3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x)
export const len3=(a:V3)=>Math.hypot(a.x,a.y,a.z)
export const dist3=(a:V3,b:V3)=>len3(sub3(a,b))
export const unit3=(a:V3):V3=>scale3(a,1/(len3(a)||1))
export const center3=(p:Params):V3=>v3(p.x??0,p.y??0,p.z??0)
export function rotate3(a:V3,p:Params):V3 {const z=p.rz??0;return v3(a.x*Math.cos(z)-a.y*Math.sin(z),a.x*Math.sin(z)+a.y*Math.cos(z),a.z)}
export const transform3=(a:V3,p:Params):V3=>add3(center3(p),rotate3(scale3(a,p.scale??1),p))
export const pointKey=(a:V3)=>[a.x,a.y,a.z].map(x=>Math.round(x/CONTACT_EPS)).join(',')
export function basis3(n:V3):[V3,V3] {
  const u=unit3(cross3(n,Math.abs(n.z)<.9?v3(0,0,1):v3(0,1,0)))
  return [u,cross3(unit3(n),u)]
}
