import { distToCurve, intersect } from '../geometry/intersect'
import { pathNearest, pathParameter, pathPoint, type InkPath } from '../ink/paths'
import { paintBoundary, paintingPaths, PAINT_BOUNDARY } from './areas'
import { editPaint } from './edit'
import { ELEMENTS, type ElementId, type SigilDoc, type SigilAnalysis } from '../sigil/types'
import { dist, type V2 } from '../math/vec'
import type { PaintBand, PaintContext } from './types'
import { sourceWindow,windowRanges } from './ring'

export type PaintRange = 'whole' | 'section' | 'range'
export interface PaintEditor {
  mode:'fill'|'stroke'|'picker'; target:'fill'|'stroke'; color:ElementId; strength:number; erase:boolean
  range:PaintRange; rangeFrom:number; rangeTo:number; selectedOnly:boolean; rotations:number; mirror:boolean; cx:number; cy:number; axis:number; showAreas:boolean
  sourceSnap:boolean;fillRange:'region'|'band'|'confluence';fusionWidth:number
}
export const defaultPaintEditor=():PaintEditor=>({mode:'fill',target:'fill',color:'fire',strength:1,erase:false,range:'section',rangeFrom:0,rangeTo:1,selectedOnly:false,rotations:1,mirror:false,cx:0,cy:0,axis:90,showAreas:true,sourceSnap:true,fillRange:'region',fusionWidth:.2})
export function replaceDrawingColor(doc:SigilDoc,from:ElementId,to:ElementId):SigilDoc {
  if(doc.dimension===3)throw new Error('paint.editor.planarOnly')
  if(!ELEMENTS.includes(from)||!ELEMENTS.includes(to))throw new Error('paint.invalid')
  if(from===to)return doc
  const bands=(xs:PaintBand[]|undefined)=>xs?.map(b=>b.color===from?{...b,color:to}:b)
  return {...doc,paint:doc.paint?{...doc.paint,bands:bands(doc.paint.bands)!}:undefined,
    areaPaint:doc.areaPaint?{...doc.areaPaint,fills:doc.areaPaint.fills.map(f=>f.color===from?{...f,color:to}:f)}:undefined,
    shapes:doc.shapes.map(s=>s.paint?.some(b=>b.color===from)?{...s,paint:bands(s.paint)}:s)}
}
/** Drawing colors are available independently of economic rights. Actual gains
 * still consult the game's researched PaintContext. */
const drawingContext:PaintContext={version:1,grade:1,budget:Infinity,colors:[...ELEMENTS],laws:[],levels:{}}
export function editStroke(doc:SigilDoc,ids:readonly string[],bands:Pick<PaintBand,'from'|'to'>[],color?:ElementId,strength=1):SigilDoc {
  if(doc.dimension===3)throw new Error('paint.editor.planarOnly')
  let next=doc
  for(const band of bands){
    if(!Number.isFinite(band.from)||!Number.isFinite(band.to)||band.from<0||band.to>1||band.to<band.from)throw new Error('paint.invalid')
    if(band.to-band.from>1e-10)next=editPaint(next,ids,drawingContext,{...band,color,strength})
  }
  if(next===doc)return doc
  return {...next,shapes:next.shapes.map(s=>s.guide?doc.shapes.find(old=>old.id===s.id)??s:s)}
}
export interface StrokeHit { id:string; path:InkPath; index:number; t:number; at:number; distance:number }
export function strokeAt(doc:SigilDoc,p:V2,radius:number,ids?:ReadonlySet<string>):StrokeHit|undefined {
  let hit:StrokeHit|undefined
  for(const s of [paintBoundary(),...doc.shapes]) {
    if(ids&&!ids.has(s.id))continue
    const paths=paintingPaths(s)
    paths.forEach((path,index)=>{
      const distance=distToCurve(p,path.curve)
      if(distance>radius||hit&&distance>=hit.distance)return
      const t=pathParameter(path,pathNearest(path,p))
      hit={id:s.id,path,index,t,at:(path.offset+path.length*t)/path.total,distance}
    })
  }
  return hit
}
export function strokeSection(doc:SigilDoc,hit:StrokeHit,extraCuts:readonly number[]=[]):[number,number] {
  const cuts=[0,1,...extraCuts],path=hit.path
  for(const s of [paintBoundary(),...doc.shapes])for(const q of paintingPaths(s)) {
    if(s.id===hit.id&&q.offset===path.offset)continue
    for(const p of intersect(path.curve,q.curve,1e-8))cuts.push(pathParameter(path,p))
  }
  const sorted=[...new Set(cuts.map(t=>Math.round(t*1e10)/1e10))].sort((a,b)=>a-b)
  let lo=0,hi=1
  if(hit.t>=1-1e-10)lo=sorted.at(-2)??0
  else for(const t of sorted){if(t<=hit.t+1e-10)lo=t;else {hi=t;break}}
  return [(path.offset+path.length*lo)/path.total,(path.offset+path.length*hi)/path.total]
}
export function sourceStrokeCuts(a:SigilAnalysis,hit:StrokeHit):number[]{
  const c=hit.path.curve
  if(c.t!=='circle')return []
  return a.cores.filter(x=>x.value>0&&x.core.kind!=='sub'&&x.core.vertices.every(p=>dist(p,c.c)<c.r-1e-8))
    .flatMap(x=>{const w=sourceWindow(x.core,c.c),mod=(n:number)=>((n%1)+1)%1;return w?[mod(w.from),mod(w.to)]:[]})
}
/** A section crossing the arbitrary +x seam remains one paint operation. */
export function strokeSections(doc:SigilDoc,hit:StrokeHit,extraCuts:readonly number[]=[]):[number,number][] {
  if(hit.path.curve.t!=='circle')return [strokeSection(doc,hit,extraCuts)]
  const cuts=[...extraCuts]
  for(const s of [paintBoundary(),...doc.shapes])for(const path of paintingPaths(s)){
    if(s.id===hit.id&&path.offset===hit.path.offset)continue
    for(const p of intersect(hit.path.curve,path.curve,1e-8))cuts.push(pathParameter(hit.path,p))
  }
  const sorted=[...new Set(cuts.map(t=>Math.round(t*1e10)/1e10))].sort((a,b)=>a-b)
  if(!sorted.length)return [[0,1]]
  const index=sorted.findIndex(t=>t>hit.t+1e-10),lo=index===0?sorted.at(-1)!-1:sorted[index<0?sorted.length-1:index-1],hi=index<0?sorted[0]+1:sorted[index]
  return travelRanges(lo,hi)
}
export function sourceStrokeIds(a:SigilAnalysis,hit:StrokeHit):string[]{
  const c=hit.path.curve
  if(c.t!=='circle')return []
  return a.cores.filter(x=>x.value>0&&x.core.kind!=='sub'&&x.core.vertices.every(p=>dist(p,c.c)<c.r-1e-8))
    .flatMap(x=>{const w=sourceWindow(x.core,c.c);return w&&windowRanges(w).some(([lo,hi])=>hit.t>=lo&&hit.t<=hi)?x.core.shapeIds:[]})
}
export function snapStrokeSource(a:SigilAnalysis,hit:StrokeHit,ppu:number):StrokeHit {
  const c=hit.path.curve
  if(c.t!=='circle')return hit
  let t=hit.t,gap=Infinity
  for(const cut of sourceStrokeCuts(a,hit)){const distance=Math.abs(((cut-hit.t+.5)%1+1)%1-.5)*Math.PI*2*c.r*ppu;if(distance<gap&&distance<=12){gap=distance;t=cut}}
  return t===hit.t?hit:{...hit,t,at:(hit.path.offset+hit.path.length*t)/hit.path.total}
}
export function strokeColorAt(doc:SigilDoc,hit:StrokeHit):PaintBand|undefined {
  const bands=hit.id===PAINT_BOUNDARY?doc.paint?.bands:doc.shapes.find(s=>s.id===hit.id)?.paint
  return bands?.find(b=>b.from<=hit.at&&b.to>hit.at)
}
export function strokeRangePath(doc:SigilDoc,id:string,from=0,to=1):string {
  const s=id===PAINT_BOUNDARY?paintBoundary():doc.shapes.find(s=>s.id===id)
  if(!s)return ''
  const parts:string[]=[]
  for(const path of paintingPaths(s)){
    const lo=Math.max(0,(from*path.total-path.offset)/path.length),hi=Math.min(1,(to*path.total-path.offset)/path.length)
    if(hi<=lo)continue
    const a=pathPoint(path,lo),b=pathPoint(path,hi)
    let d=`M${a.x},${a.y}`
    if(path.curve.t==='circle'){const m=pathPoint(path,(lo+hi)/2),r=path.curve.r;d+=`A${r},${r} 0 0,1 ${m.x},${m.y} A${r},${r} 0 0,1 ${b.x},${b.y}`}
    else d+=`L${b.x},${b.y}`
    parts.push(d)
  }
  return parts.join(' ')
}
/** Unwrapped travel permits painting across a circle's zero point in either direction. */
export function travelRanges(from:number,to:number):[number,number][] {
  let lo=Math.min(from,to),hi=Math.max(from,to)
  if(hi-lo>=1)return [[0,1]]
  const turn=Math.floor(lo);lo-=turn;hi-=turn
  return hi<=1?[[lo,hi]]:[[lo,1],[0,hi-1]]
}
export const nearestTravel=(previous:number,next:number,closed:boolean)=>closed?previous+((next-previous+.5)%1+1)%1-.5:next
export function paintPoints(p:V2,settings:PaintEditor,deduplicate=true):V2[] {
  const points:V2[]=[],x=p.x-settings.cx,y=p.y-settings.cy
  for(let i=0;i<settings.rotations;i++){
    const a=i*Math.PI*2/settings.rotations,q={x:settings.cx+x*Math.cos(a)-y*Math.sin(a),y:settings.cy+x*Math.sin(a)+y*Math.cos(a)}
    points.push(q)
    if(settings.mirror){const a=settings.axis*Math.PI/90,dx=q.x-settings.cx,dy=q.y-settings.cy;points.push({x:settings.cx+dx*Math.cos(a)+dy*Math.sin(a),y:settings.cy+dx*Math.sin(a)-dy*Math.cos(a)})}
  }
  return deduplicate?points.filter((q,i)=>!points.slice(0,i).some(p=>dist(p,q)<1e-9)):points
}
