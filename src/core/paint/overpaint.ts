import { add3, cross3, dist3, dot3, scale3, sub3, v3, type V3 } from './vector'
import { shapePaths } from '../ink/paths'
import { cloneDoc, resolveDoc } from '../sigil/ops'
import type { SigilDoc } from '../sigil/types'

type Path = { id:string; offset:number; length:number; total:number } & (
  { kind:'line'; a:V3; b:V3 } | { kind:'circle'; c:V3; r:number; n:V3; u:V3 })
const EPS=1e-8,TAU=2*Math.PI
/** Only authored peers share strokes. Reference interfaces and the enclosing boundary are separate layers. */
function paths(doc:SigilDoc):Path[]{
  const out:Path[]=[]
  for(const s of resolveDoc(cloneDoc(doc)).shapes)for(const p of shapePaths({...s,guide:false})){
    const base={id:s.id,offset:p.offset,length:p.length,total:p.total},c=p.curve
    if(c.t==='seg')out.push({...base,kind:'line',a:v3(c.a.x,c.a.y),b:v3(c.b.x,c.b.y)})
    else if(c.t==='circle')out.push({...base,kind:'circle',c:v3(c.c.x,c.c.y),r:c.r,n:v3(0,0,1),u:v3(1)})
  }
  return out
}
/** Exact interval transport makes a subsequent stroke replace coincident geometry, including manual polygon edges. */
export function overpaintIntervals(doc:SigilDoc,selection:Set<string>,from:number,to:number):Map<string,[number,number][]> {
  const all=paths(doc),changed=all.filter(p=>selection.has(p.id)),out=new Map<string,[number,number][]>();let work=0
  const add=(p:Path,lo:number,hi:number)=>{
    const a=Math.max(0,(p.offset+lo*p.length)/p.total),b=Math.min(1,(p.offset+hi*p.length)/p.total)
    if(b-a>EPS){const xs=out.get(p.id)??[];xs.push([a,b]);out.set(p.id,xs)}
  }
  for(const a of changed){
    const lo=Math.max(0,(from*a.total-a.offset)/a.length),hi=Math.min(1,(to*a.total-a.offset)/a.length)
    if(!(hi>lo))continue
    for(const b of all){
      if(a.kind==='line'&&b.kind==='line'){
        const d=sub3(b.b,b.a),length=dot3(d,d)
        if(length<EPS*EPS||dist3(cross3(sub3(a.a,b.a),d),v3())>EPS*Math.sqrt(length)
          ||dist3(cross3(sub3(a.b,b.a),d),v3())>EPS*Math.sqrt(length))continue
        const first=add3(a.a,scale3(sub3(a.b,a.a),lo)),last=add3(a.a,scale3(sub3(a.b,a.a),hi))
        const x=dot3(sub3(first,b.a),d)/length,y=dot3(sub3(last,b.a),d)/length
        const start=Math.max(0,Math.min(x,y)),end=Math.min(1,Math.max(x,y))
        if(end-start<=EPS)continue
        if(++work>100000)throw new Error('paint.budget')
        add(b,start,end)
      }else if(a.kind==='circle'&&b.kind==='circle'&&dist3(a.c,b.c)<EPS&&Math.abs(a.r-b.r)<EPS
        &&dist3(cross3(a.n,b.n),v3())<EPS){
        if(++work>100000)throw new Error('paint.budget')
        const phase=Math.atan2(dot3(a.u,cross3(b.n,b.u)),dot3(a.u,b.u))/TAU,sign=dot3(a.n,b.n)<0?-1:1
        let x=sign>0?phase+lo:phase-hi,y=x+hi-lo;const turn=Math.floor(x);x-=turn;y-=turn
        add(b,x,Math.min(1,y));if(y>1)add(b,0,y-1)
      }
    }
  }
  for(const [id,xs]of out){xs.sort((a,b)=>a[0]-b[0]);const merged:[number,number][]=[]
    for(const x of xs){const last=merged.at(-1);if(last&&x[0]<=last[1]+EPS)last[1]=Math.max(last[1],x[1]);else merged.push(x)}out.set(id,merged)}
  return out
}
