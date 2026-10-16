import { distToCurve } from '../geometry/intersect'
import { inConvexPolygon, dist, TAU, type V2 } from '../math/vec'
import type { CircleF, Core, Curve, ElementId, SigilDoc } from '../sigil/types'
import type { PaintGeometry, PaintStroke } from './geometry'
import { colorOverlay, paintField, type PaintWork } from './field'

const EPS=1e-8,mod=(n:number)=>((n%1)+1)%1
export interface PatternTransform { point(p:V2):V2; inverse(p:V2):V2; mirror:boolean }
type Stroke={curve:Extract<Curve,{t:'seg'|'circle'}>;from:number;to:number;color:ElementId;strength:number;length:number}
const point=(s:PaintStroke,t:number):V2=>s.kind==='line'?{x:s.origin.x+s.u.x*t,y:s.origin.y+s.u.y*t}
  :{x:s.origin.x+s.radius!*(s.u.x*Math.cos(t*TAU)-s.u.y*Math.sin(t*TAU)),y:s.origin.y+s.radius!*(s.u.y*Math.cos(t*TAU)+s.u.x*Math.sin(t*TAU))}
const remap=(e:ElementId,first:ElementId,second:ElementId)=>e===second?first:e===first?second:e
function pieces(g:PaintGeometry,circle:CircleF,allowed:ReadonlySet<ElementId>,exclude:ReadonlySet<string>,map:(p:V2)=>V2,mirror:boolean,first:ElementId,second:ElementId):Stroke[]{
  const out:Stroke[]=[]
  for(const s of g.strokes){
    if(s.kind==='sphere'||!allowed.has(s.color)||s.ids.some(id=>exclude.has(id)))continue
    const intervals:[number,number][]=[]
    if(s.kind==='line'){
      const dx=circle.c.x-s.origin.x,dy=circle.c.y-s.origin.y,h=dx*s.u.x+dy*s.u.y,d2=dx*dx+dy*dy-h*h
      if(d2>circle.r**2)continue
      const half=Math.sqrt(Math.max(0,circle.r**2-d2)),lo=Math.max(s.from,h-half),hi=Math.min(s.to,h+half)
      if(hi>lo+EPS)intervals.push([lo,hi])
    }else{
      const c={x:s.origin.x,y:s.origin.y},d=dist(c,circle.c),r=s.radius!,cuts=[s.from,s.to]
      if(d>r+circle.r+EPS||d+r<circle.r-EPS){if(d+r<circle.r+EPS)intervals.push([s.from,s.to]);else continue}
      else if(d+circle.r<r-EPS)continue
      else if(d<=EPS){if(r<=circle.r+EPS)intervals.push([s.from,s.to])}
      else{
        const q=(r*r+d*d-circle.r**2)/(2*r*d)
        if(q<=-1)intervals.push([s.from,s.to])
        else if(q<1){
          const angle=Math.atan2(circle.c.y-c.y,circle.c.x-c.x)-Math.atan2(s.u.y,s.u.x),half=Math.acos(q)
          for(const t of [mod((angle-half)/TAU),mod((angle+half)/TAU)])if(t>s.from&&t<s.to)cuts.push(t)
          cuts.sort((a,b)=>a-b)
          for(let i=1;i<cuts.length;i++)if(dist(point(s,(cuts[i-1]+cuts[i])/2),circle.c)<=circle.r+EPS)intervals.push([cuts[i-1],cuts[i]])
        }
      }
    }
    for(const [lo,hi]of intervals){
      const color=remap(s.color,first,second)
      if(s.kind==='line'){
        const a=map(point(s,lo)),b=map(point(s,hi)),length=dist(a,b)
        out.push({curve:{t:'seg',a,b},from:0,to:1,color,strength:s.strength,length})
      }else{
        const c=map({x:s.origin.x,y:s.origin.y}),a=map(point(s,mirror?hi:lo)),from=mod(Math.atan2(a.y-c.y,a.x-c.x)/TAU),span=hi-lo
        const base={curve:{t:'circle' as const,c,r:s.radius!},color,strength:s.strength,length:TAU*s.radius!}
        for(const turn of [0,1]){const start=Math.max(0,from-turn),end=Math.min(1,from+span-turn);if(end>start+EPS)out.push({...base,from:start,to:end})}
      }
    }
  }
  return out
}
function lineAgreement(a:Stroke[],b:Stroke[],spend:PaintWork):number|undefined {
  if(!spend(a.length*b.length))return
  const mass=(xs:Stroke[])=>xs.reduce((n,s)=>n+(s.to-s.from)*s.length*s.strength,0)
  let match=0
  for(const x of a)for(const y of b){
    if(x.color!==y.color||x.curve.t!==y.curve.t)continue
    let overlap=0
    if(x.curve.t==='circle'&&y.curve.t==='circle'){
      if(dist(x.curve.c,y.curve.c)>EPS||Math.abs(x.curve.r-y.curve.r)>EPS)continue
      overlap=Math.max(0,Math.min(x.to,y.to)-Math.max(x.from,y.from))*x.length
    }else if(x.curve.t==='seg'&&y.curve.t==='seg'){
      const origin=x.curve.a,u={x:(x.curve.b.x-origin.x)/x.length,y:(x.curve.b.y-origin.y)/x.length}
      const cross=(p:V2)=>Math.abs((p.x-origin.x)*u.y-(p.y-origin.y)*u.x)
      if(cross(y.curve.a)>EPS||cross(y.curve.b)>EPS)continue
      const project=(p:V2)=>(p.x-origin.x)*u.x+(p.y-origin.y)*u.y,lo=project(y.curve.a),hi=project(y.curve.b)
      overlap=Math.max(0,Math.min(x.length,Math.max(lo,hi))-Math.max(0,Math.min(lo,hi)))
    }
    match+=overlap*Math.min(x.strength,y.strength)
  }
  const union=mass(a)+mass(b)-match
  return union>EPS?Math.min(1,Math.max(0,match/union)):1
}
const mappedCurve=(c:Curve,map:(p:V2)=>V2):Curve=>c.t==='circle'?{...c,c:map(c.c)}:c.t==='seg'?{...c,a:map(c.a),b:map(c.b)}:{...c,o:map(c.o)}
const touches=(c:Curve,disc:CircleF)=>c.t==='circle'?dist(c.c,disc.c)<=c.r+disc.r+EPS&&dist(c.c,disc.c)+disc.r>=c.r-EPS
  :c.t==='seg'&&distToCurve(disc.c,c)<=disc.r+EPS

/** Compare complete visible local patterns. Clear/clear creates no evidence;
 * the caller supplies actual core coloring as the required strength anchor. */
export function planarPattern(doc:SigilDoc,g:PaintGeometry,allowed:ReadonlySet<ElementId>,spend:PaintWork){
  const field=paintField(doc,allowed)
  return {complete:field.complete,compare(first:CircleF,second:CircleF,a:Core,b:Core,xf:PatternTransform):number|undefined{
    const unlike=a.element!==b.element||a.kind!==b.kind
    const left=pieces(g,first,allowed,new Set(unlike?a.shapeIds:[]),p=>p,false,a.element,a.element)
    const right=pieces(g,second,allowed,new Set(unlike?b.shapeIds:[]),xf.inverse,xf.mirror,a.element,b.element)
    const lines=lineAgreement(left,right,spend)
    if(lines===undefined||!field.complete)return
    if(!field.curves.length)return lines
    const curves:Curve[]=[{t:'circle',c:first.c,r:first.r}]
    for(const c of field.curves){
      if(touches(c,first))curves.push(c)
      if(touches(c,second))curves.push(mappedCurve(c,xf.inverse))
    }
    if(unlike)for(const [core,map]of [[a,(p:V2)=>p],[b,xf.inverse]] as const)for(const [x,y]of core.edges)curves.push({t:'seg',a:map(x),b:map(y)})
    const cells=colorOverlay(curves,spend)
    if(!cells)return
    if(!spend(cells.regions.length*Math.max(1,doc.areaPaint?.fills.length??0)*2))return
    let match=0,union=0
    for(const cell of cells.regions){
      const p=cell.probe,q=xf.point(p)
      if(dist(p,first.c)>=first.r+EPS||unlike&&(inConvexPolygon(p,a.vertices,0)||inConvexPolygon(q,b.vertices,0)))continue
      const x=field.at(p),y=field.at(q),same=x&&y&&x.color===remap(y.color,a.element,b.element)
      match+=cell.area*(same?Math.min(x.strength,y.strength):0)
      union+=cell.area*(same?Math.max(x.strength,y.strength):(x?.strength??0)+(y?.strength??0))
    }
    return Math.min(lines,union>EPS?Math.min(1,match/union):1)
  }}
}
