import Decimal from 'break_eternity.js'
import type { CircleF, Core, ElementId, SigilAnalysis } from '../sigil/types'
import { dist, type V2 } from '../math/vec'
import { v3 } from '../spatial/math'
import { circlePaint, type PaintGeometry } from './geometry'
import { correspondingColors } from './profile'
import type { PaintBand } from './types'

const TAU=2*Math.PI, WORK_LIMIT=100_000
interface Match { score:number; ids:string[] }
/** Source circles form a complete rotational orbit around the ward, a visible
 * local circle center, or their shared centroid. A missing/unpainted member
 * cannot be replaced by a convenient pair from the same orbit. */
export function planarColorSymmetry(a:SigilAnalysis,geometry:PaintGeometry,cores:Core[],rates:Map<string,Decimal>,allowed:Set<ElementId>,circleBands?:(c:CircleF)=>PaintBand[]) {
  const sources=new Map<string,Match>(),tol=a.features.tol
  let work=0,complete=true
  const spend=()=>{if(++work>WORK_LIMIT){complete=false;return false}return true}
  const painted=a.features.circles.map(circle=>({circle,bands:circleBands?.(circle)??circlePaint(geometry,v3(circle.c.x,circle.c.y),circle.r)}))
  const colored=painted.filter(c=>c.bands.some(b=>allowed.has(b.color)))
  if(!colored.length)return {sources,complete}
  const circles=painted.flatMap(({circle,bands})=>{
    if(!colored.some(c=>Math.abs(c.circle.r-circle.r)<=tol))return []
    const members=cores.filter(c=>allowed.has(c.element)&&rates.get(c.id)!.gt(0)&&c.vertices.length>1
      &&c.vertices.every(p=>dist(p,circle.c)<=circle.r+tol))
    return members.length?[{circle,members,bands}]:[]
  })
  if(circles.length<2||!circles.some(c=>c.bands.length))return {sources,complete}
  const centers:V2[]=[{x:0,y:0}]
  const addCenter=(p:V2)=>{if(!centers.some(q=>dist(p,q)<=tol))centers.push(p)}
  for(const c of a.features.circles)addCenter(c.c)
  const radii:typeof circles[]=[]
  for(const c of circles){const group=radii.find(g=>Math.abs(g[0].circle.r-c.circle.r)<=tol);if(group)group.push(c);else radii.push([c])}
  for(const group of radii)if(group.length>1)addCenter({x:group.reduce((n,c)=>n+c.circle.c.x,0)/group.length,y:group.reduce((n,c)=>n+c.circle.c.y,0)/group.length})
  const turn=(p:V2,center:V2,angle:number)=>({x:center.x+(p.x-center.x)*Math.cos(angle)-(p.y-center.y)*Math.sin(angle),
    y:center.y+(p.x-center.x)*Math.sin(angle)+(p.y-center.y)*Math.cos(angle)})
  const corresponds=(x:Core,y:Core,center:V2,angle:number)=>{
    if(!spend()||dist(turn(x.center,center,angle),y.center)>tol||Math.abs(x.circumR-y.circumR)>tol)return false
    // Different elemental glyphs can occupy a repeating color cycle. Identical
    // glyphs must also preserve their actual orientation, including spokes.
    if(x.kind!==y.kind||x.element!==y.element)return true
    if(x.vertices.length!==y.vertices.length)return false
    const used=new Set<number>()
    for(const p of x.vertices){
      const q=turn(p,center,angle),index=y.vertices.findIndex((v,i)=>!used.has(i)&&dist(q,v)<=tol)
      if(index<0)return false
      used.add(index)
    }
    return true
  }
  const cyclic=(elements:ElementId[])=>{
    for(let p=1;p<=elements.length;p++)if(elements.length%p===0&&elements.every((e,i)=>e===elements[i%p]))
      return new Set(elements.slice(0,p)).size===p
    return false
  }
  const seen=new Set<string>()
  outer:for(const center of centers)for(const radiusGroup of radii){
    const rings:{distance:number;members:typeof circles}[]=[]
    for(const c of radiusGroup){
      if(!spend())break outer
      const distance=dist(c.circle.c,center)
      if(distance<=tol)continue
      const ring=rings.find(r=>Math.abs(r.distance-distance)<=tol)
      if(ring)ring.members.push(c);else rings.push({distance,members:[c]})
    }
    for(const {members}of rings){
      const n=members.length
      if(n<2||n>64)continue
      const orbit=members.slice().sort((x,y)=>Math.atan2(x.circle.c.y-center.y,x.circle.c.x-center.x)-Math.atan2(y.circle.c.y-center.y,y.circle.c.x-center.x))
      const first=orbit[0],step=TAU/n
      if(orbit.some((c,i)=>dist(turn(first.circle.c,center,step*i),c.circle.c)>tol))continue
      const key=orbit.map(c=>c.circle.id).sort().join('|')
      if(seen.has(key))continue
      seen.add(key)
      for(const source of first.members){
        const matched=[source]
        for(let i=1;i<n;i++){
          const candidates=orbit[i].members.filter(c=>!matched.some(m=>m.id===c.id)&&corresponds(source,c,center,step*i))
          candidates.sort((x,y)=>{
            const quality=(c:Core)=>correspondingColors(first.bands,orbit[i].bands,source.element,c.element,-step*i)
              *Decimal.min(rates.get(source.id)!,rates.get(c.id)!).div(Decimal.max(rates.get(source.id)!,rates.get(c.id)!)).toNumber()
            return quality(y)-quality(x)
          })
          if(!candidates.length)break
          matched.push(candidates[0])
        }
        if(!complete)break outer
        if(matched.length!==n||!cyclic(matched.map(c=>c.element)))continue
        const coverage=Math.min(...matched.map((c,i)=>correspondingColors(first.bands,orbit[i].bands,source.element,c.element,-step*i)))
        const values=matched.map(c=>rates.get(c.id)!),balance=values.reduce((x,y)=>Decimal.min(x,y)).div(values.reduce((x,y)=>Decimal.max(x,y))).toNumber()
        const score=coverage**2*balance,ids=[...new Set([...orbit.map(c=>c.circle.id),...matched.flatMap(c=>c.shapeIds)])]
        for(const c of matched)if(score>(sources.get(c.id)?.score??0))sources.set(c.id,{score,ids})
      }
    }
  }
  return {sources,complete}
}
