import type { Params } from '../sigil/types'
import type { V3 } from './types'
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
export function rotate3(a:V3,p:Params):V3 {
  const x=p.rx??0,y=p.ry??0,z=p.rz??0
  const b=v3(a.x,a.y*Math.cos(x)-a.z*Math.sin(x),a.y*Math.sin(x)+a.z*Math.cos(x))
  const c=v3(b.x*Math.cos(y)+b.z*Math.sin(y),b.y,-b.x*Math.sin(y)+b.z*Math.cos(y))
  return v3(c.x*Math.cos(z)-c.y*Math.sin(z),c.x*Math.sin(z)+c.y*Math.cos(z),c.z)
}
export const transform3=(a:V3,p:Params):V3=>add3(center3(p),rotate3(scale3(a,p.scale??1),p))
/** Plane direction ignores an in-plane spin and treats opposite normals as the same plane. */
export function hasDifferentPlaneDirections(poses:readonly Params[]):boolean {
  const normals=poses.map(p=>rotate3(v3(0,0,1),p))
  return normals.some((n,i)=>normals.slice(i+1).some(m=>Math.abs(dot3(n,m))<1-CONTACT_EPS))
}
export function inverseRotate3(a:V3,p:Params):V3 {
  return v3(dot3(a,rotate3(v3(1,0,0),p)),dot3(a,rotate3(v3(0,1,0),p)),dot3(a,rotate3(v3(0,0,1),p)))
}
/** Rotation matrix columns -> saved Rz Ry Rx angles. */
export function rotationParams(u:V3,w:V3,n:V3):Params {
  const ry=Math.asin(Math.max(-1,Math.min(1,-u.z)))
  return Math.abs(Math.cos(ry))>1e-10 ? {rx:Math.atan2(w.z,n.z),ry,rz:Math.atan2(u.y,u.x)} : {rx:0,ry,rz:Math.atan2(-w.x,w.y)}
}
export function composeRotation(a:Params,b:Params):Params {
  const axis=(p:V3)=>rotate3(rotate3(p,b),a)
  return rotationParams(axis(v3(1,0,0)),axis(v3(0,1,0)),axis(v3(0,0,1)))
}
export function localPose(world:Params,plane:Params):Params {
  const p=inverseRotate3(sub3(center3(world),center3(plane)),plane),axis=(p:V3)=>inverseRotate3(rotate3(p,world),plane)
  return {...world,x:p.x,y:p.y,z:p.z,...rotationParams(axis(v3(1,0,0)),axis(v3(0,1,0)),axis(v3(0,0,1)))}
}
export const pointKey=(a:V3)=>[a.x,a.y,a.z].map(x=>Math.round(x/CONTACT_EPS)).join(',')
export function basis3(n:V3):[V3,V3] {
  const u=unit3(cross3(n,Math.abs(n.z)<.9?v3(0,0,1):v3(0,1,0)))
  return [u,cross3(unit3(n),u)]
}
export interface Circle3 { c:V3;r:number;n:V3 }
/** Exact farthest point of a circle from a sphere center; display samples are irrelevant. */
export function circleMaxDistance(circle:Circle3,center=v3()):number {
  const d=sub3(circle.c,center),height=dot3(d,unit3(circle.n)),inPlane=len3(sub3(d,scale3(unit3(circle.n),height)))
  return Math.hypot(height,inPlane+circle.r)
}
export function spherePlane(c:V3,r:number,o:V3,n:V3):Circle3|null {
  n=unit3(n);const d=dot3(sub3(c,o),n),q=r*r-d*d
  if(q<=CONTACT_EPS*CONTACT_EPS)return null
  return {c:sub3(c,scale3(n,d)),r:Math.sqrt(q),n}
}
export function sphereSphere(a:V3,ra:number,b:V3,rb:number):Circle3|null {
  const d=dist3(a,b)
  if(d<=CONTACT_EPS||d>=ra+rb-CONTACT_EPS||d<=Math.abs(ra-rb)+CONTACT_EPS)return null
  const n=scale3(sub3(b,a),1/d),x=(d*d+ra*ra-rb*rb)/(2*d),r2=ra*ra-x*x
  return r2>CONTACT_EPS*CONTACT_EPS?{c:add3(a,scale3(n,x)),r:Math.sqrt(r2),n}:null
}
/** Analytic trilateration. Singular, coincident and tangent arrangements have no transverse node. */
export function threeSpheres(a:V3,ra:number,b:V3,rb:number,c:V3,rc:number):V3[] {
  const d=dist3(a,b);if(d<=CONTACT_EPS)return []
  const ex=scale3(sub3(b,a),1/d),ac=sub3(c,a),i=dot3(ex,ac),rem=sub3(ac,scale3(ex,i)),j=len3(rem)
  if(j<=CONTACT_EPS)return []
  const ey=scale3(rem,1/j),ez=cross3(ex,ey),x=(ra*ra-rb*rb+d*d)/(2*d)
  const y=(ra*ra-rc*rc+i*i+j*j-2*i*x)/(2*j),z2=ra*ra-x*x-y*y
  if(z2<=Math.max(CONTACT_EPS*CONTACT_EPS,16*Number.EPSILON*ra*ra))return []
  const base=add3(a,add3(scale3(ex,x),scale3(ey,y))),z=Math.sqrt(z2)
  return [add3(base,scale3(ez,z)),sub3(base,scale3(ez,z))].filter(p=>[ [a,ra],[b,rb],[c,rc] ].every(([o,r])=>Math.abs(dist3(p,o as V3)-(r as number))<=CONTACT_EPS))
}
export function circlePoints(c:Circle3,count=64):V3[] {
  const [u,w]=basis3(c.n)
  return Array.from({length:count+1},(_,i)=>add3(c.c,add3(scale3(u,c.r*Math.cos(i*Math.PI*2/count)),scale3(w,c.r*Math.sin(i*Math.PI*2/count)))))
}
export function segmentContact(a:V3,b:V3,c:V3,d:V3):V3|null {
  const u=sub3(b,a),w=sub3(d,c),r=sub3(a,c),aa=dot3(u,u),bb=dot3(u,w),cc=dot3(w,w),dd=dot3(u,r),ee=dot3(w,r),det=aa*cc-bb*bb
  if(aa<=CONTACT_EPS**2||cc<=CONTACT_EPS**2)return null
  if(Math.abs(det)<=CONTACT_EPS**2*aa*cc)return null
  const s=(bb*ee-cc*dd)/det,t=(aa*ee-bb*dd)/det
  if(s<-CONTACT_EPS||s>1+CONTACT_EPS||t<-CONTACT_EPS||t>1+CONTACT_EPS)return null
  const p=add3(a,scale3(u,s)),q=add3(c,scale3(w,t))
  return dist3(p,q)<=CONTACT_EPS?scale3(add3(p,q),.5):null
}
export function circleContacts(a:Circle3,b:Circle3):V3[] {
  const n=unit3(a.n),m=unit3(b.n),d=cross3(n,m),d2=dot3(d,d)
  if(d2>CONTACT_EPS**2) {
    const h=dot3(n,a.c),k=dot3(m,b.c),origin=scale3(add3(scale3(cross3(m,d),h),scale3(cross3(d,n),k)),1/d2),dir=unit3(d)
    const offset=sub3(origin,a.c),t=-dot3(offset,dir),base=add3(origin,scale3(dir,t)),q=a.r*a.r-dist3(base,a.c)**2
    if(q<-(CONTACT_EPS**2))return []
    const points=q<=CONTACT_EPS**2?[base]:[add3(base,scale3(dir,Math.sqrt(q))),sub3(base,scale3(dir,Math.sqrt(q)))]
    return points.filter(p=>Math.abs(dist3(p,b.c)-b.r)<=CONTACT_EPS)
  }
  if(Math.abs(dot3(sub3(b.c,a.c),n))>CONTACT_EPS)return []
  const delta=sub3(b.c,a.c),distance=len3(delta)
  if(distance<=CONTACT_EPS||distance>a.r+b.r+CONTACT_EPS||distance<Math.abs(a.r-b.r)-CONTACT_EPS)return []
  const u=scale3(delta,1/distance),x=(a.r*a.r-b.r*b.r+distance*distance)/(2*distance),q=a.r*a.r-x*x,base=add3(a.c,scale3(u,x))
  if(q<-(CONTACT_EPS**2))return []
  const w=cross3(n,u)
  return q<=CONTACT_EPS**2?[base]:[add3(base,scale3(w,Math.sqrt(q))),sub3(base,scale3(w,Math.sqrt(q)))]
}
export function segmentCircle(a:V3,b:V3,c:Circle3):V3[] {
  const d=sub3(b,a),n=unit3(c.n),den=dot3(d,n),offset=dot3(sub3(a,c.c),n)
  if(Math.abs(den)>CONTACT_EPS) {
    const t=-offset/den,p=add3(a,scale3(d,t))
    return t>=-CONTACT_EPS&&t<=1+CONTACT_EPS&&Math.abs(dist3(p,c.c)-c.r)<=CONTACT_EPS?[p]:[]
  }
  if(Math.abs(offset)>CONTACT_EPS)return []
  const q=sub3(a,c.c),aa=dot3(d,d),bb=2*dot3(d,q),cc=dot3(q,q)-c.r*c.r,disc=bb*bb-4*aa*cc
  if(aa<=CONTACT_EPS**2||disc<-(CONTACT_EPS**2))return []
  const ts=disc<=CONTACT_EPS**2?[-bb/(2*aa)]:[(-bb+Math.sqrt(disc))/(2*aa),(-bb-Math.sqrt(disc))/(2*aa)]
  return ts.filter(t=>t>=-CONTACT_EPS&&t<=1+CONTACT_EPS).map(t=>add3(a,scale3(d,t)))
}
