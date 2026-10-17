import { useEffect, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { areaColorAt, closedPaintPath, faceAt, fillArea, regionFill, resolveFill, type ResolvedFill } from '../../core/paint/areas'
import { editStroke, nearestTravel, paintPoints, strokeAt, strokeColorAt, strokeRangePath, strokeSections, sourceStrokeCuts, sourceStrokeIds, snapStrokeSource, travelRanges, type PaintEditor, type StrokeHit } from '../../core/paint/drawing'
import { shapePaths } from '../../core/ink/paths'
import { dist, type V2 } from '../../core/math/vec'
import type { SigilDoc,SigilAnalysis } from '../../core/sigil/types'
import { ringSectionAt } from '../../core/paint/ring'
import { confluenceBandAt } from '../../core/paint/confluence'
import type { Region, RegionGeometry } from '../../core/geometry/regions'
import type { FillEdge } from '../../core/paint/types'
import { useStudio } from './studioStore'
import { game } from '../runtime'
import { usePaintFaces } from './usePaintFaces'
import { assertPaintEdit, paintContext } from '../../core/paint/progression'

interface Mark { areas:ResolvedFill[];strokes:string[];pins:V2[];child?:string;empty?:boolean }
interface StrokeTravel {hit:StrokeHit;at:number;to:number;index:number}
interface PaintDrag {base:SigilDoc;settings:PaintEditor;visited:Set<string>;start:V2;last:V2;travel?:StrokeTravel[];moved:boolean}
const blank=():Mark=>({areas:[],strokes:[],pins:[]})
export function usePlanarPaint(doc:SigilDoc,ppu:number,analysis:SigilAnalysis) {
  const st=useStudio(),enabled=st.tool==='paint',settings=st.planarPaint
  const geometry=usePaintFaces(doc,enabled&&settings.target==='fill'&&(settings.fillRange??'region')==='region'&&settings.mode!=='picker')
  const areaCache=useRef(new WeakMap<Region,FillEdge[][]>())
  const drag=useRef<PaintDrag | undefined>(undefined)
  const [mark,setMark]=useState<Mark>(blank)
  const [notice,setNotice]=useState<string>()
  const radius=10/ppu
  const loops=(g:RegionGeometry,r:Region)=>{
    let value=areaCache.current.get(r);if(!value){value=regionFill(g,r);areaCache.current.set(r,value)}return value
  }
  const childAt=(p:V2)=>doc.shapes.filter(s=>!s.guide).map(s=>({s,n:R.primitives.get(s.prim)?.nested?.(s.p)}))
    .filter(({n})=>n&&dist(p,n.c)<n.r-radius).sort((a,b)=>a.n!.r-b.n!.r)[0]?.s
  const allowed=(p:V2,s:PaintEditor)=>{
    if(!s.selectedOnly)return true
    const current=useStudio.getState(),ids=new Set(current.selection)
    return current.doc.shapes.some(shape=>{
      if(!ids.has(shape.id)||shape.guide||shape.prim==='sub')return false
      if(!closedPaintPath(shape))return false
      const paths=shapePaths(shape)
      const points=paths.flatMap(path=>{
        if(path.curve.t==='circle')return Array.from({length:96},(_,i)=>({x:path.curve.t==='circle'?path.curve.c.x+path.curve.r*Math.cos(i*Math.PI/48):0,y:path.curve.t==='circle'?path.curve.c.y+path.curve.r*Math.sin(i*Math.PI/48):0}))
        return path.curve.t==='seg'?[path.curve.a]:[]
      })
      if(points.length<3)return false
      let inside=false
      for(let i=0,j=points.length-1;i<points.length;j=i++)if((points[i].y>p.y)!==(points[j].y>p.y)&&p.x<(points[j].x-points[i].x)*(p.y-points[i].y)/(points[j].y-points[i].y)+points[i].x)inside=!inside
      return inside
    })
  }
  const hitStroke=(p:V2,s:PaintEditor,source=doc)=>strokeAt(source,p,radius,s.selectedOnly?new Set(useStudio.getState().selection):undefined)
  const shapedFill=(p:V2,s:PaintEditor,source=doc):{loops:FillEdge[][];ids:string[];sourceIds?:string[]}|undefined=>{
    if(s.fillRange==='confluence')return confluenceBandAt(source,p,s.fusionWidth,paintContext(game.state)?.colors.some(e=>['fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind'].includes(e))?3:2)
    const band=ringSectionAt(analysis,source,p)
    return band&&{...band,sourceIds:band.window.core.shapeIds}
  }
  const sections=(source:SigilDoc,hit:StrokeHit,s:PaintEditor)=>s.range==='whole'?[[0,1] as [number,number]]:strokeSections(source,hit,s.sourceSnap?sourceStrokeCuts(analysis,hit):[])
  const hover=(p?:V2,alt=false)=>{
    if(!p||!enabled){setMark(blank());return}
    if(settings.mode==='picker'||alt){const hit=strokeAt(doc,p,settings.target==='fill'?3/ppu:radius);setMark({areas:[],strokes:hit?[strokeRangePath(doc,hit.id)]:[],pins:[]});return}
    const out=blank()
    for(const q of paintPoints(p,settings)) {
      if(settings.target==='fill') {
        const child=childAt(q)
        if(child){out.child=child.id;continue}
        const band=settings.fillRange==='band'||settings.fillRange==='confluence'?shapedFill(q,settings):undefined
        const face=(settings.fillRange??'region')==='region'&&geometry&&faceAt(geometry,q)
        if(allowed(q,settings)){
          if(band){out.areas.push(resolveFill(doc,{id:0,strength:1,loops:band.loops}));out.strokes.push(...(band.sourceIds??band.ids).map(id=>strokeRangePath(doc,id)))}
          else if(face)out.areas.push(resolveFill(doc,{id:0,strength:1,loops:loops(geometry!,face)}))
        }
      }else{
        const hit=hitStroke(q,settings)
        if(hit){for(const [from,to]of sections(doc,hit,settings))out.strokes.push(strokeRangePath(doc,hit.id,from,to));if(settings.sourceSnap)out.strokes.push(...sourceStrokeIds(analysis,hit).map(id=>strokeRangePath(doc,id)))}
      }
    }
    out.empty=!out.areas.length&&!out.strokes.length&&!out.child
    setMark(out)
  }
  const pick=(p:V2)=>{
    const current=useStudio.getState(),hit=strokeAt(current.doc,p,current.planarPaint.target==='fill'?3/ppu:radius),color=hit?strokeColorAt(current.doc,hit):areaColorAt(current.doc,p)
    if(color?.color){current.set({planarPaint:{...current.planarPaint,color:color.color,strength:color.strength,mode:current.planarPaint.target,erase:false}});setNotice('paint.editor.picked')}
    else setNotice('paint.editor.noColor')
  }
  const apply=(p:V2,current:PaintDrag)=>{
    let next=useStudio.getState().doc
    const s=current.settings
    const out=blank()
    for(const q of paintPoints(p,s)) {
      if(s.target==='fill') {
        if(childAt(q)||!allowed(q,s))continue
        if(s.fillRange==='band'||s.fillRange==='confluence'){
          const band=shapedFill(q,s,current.base)
          if(!band)continue
          const key='band:'+band.ids.join('|')
          if(current.visited.has(key))continue
          current.visited.add(key);next=fillArea(next,band.loops,s.erase?undefined:s.color,s.strength)
          out.areas.push(resolveFill(next,{id:0,strength:1,loops:band.loops}));continue
        }
        if(!geometry)continue
        const face=faceAt(geometry,q)
        if(!face)continue
        const key='area:'+face.id
        if(current.visited.has(key))continue
        current.visited.add(key)
        const boundary=loops(geometry,face)
        next=fillArea(next,boundary,s.erase?undefined:s.color,s.strength)
        out.areas.push(resolveFill(next,{id:0,strength:1,loops:boundary}))
      }else{
        const hit=hitStroke(q,s,next)
        if(!hit)continue
        const ranges=sections(current.base,hit,s),key=hit.id+':'+JSON.stringify(ranges)
        if(current.visited.has(key))continue
        current.visited.add(key)
        next=editStroke(next,[hit.id],ranges.map(([from,to])=>({from,to})),s.erase?undefined:s.color,s.strength)
        out.strokes.push(...ranges.map(([from,to])=>strokeRangePath(next,hit.id,from,to)))
      }
    }
    useStudio.getState().live(next)
    if(out.areas.length||out.strokes.length)setMark(out)
  }
  const down=(p:V2,alt=false)=>{
    if(!enabled)return false
    setNotice(undefined)
    if(settings.mode==='picker'||alt){pick(p);return false}
    try { assertPaintEdit(paintContext(game.state),settings.target==='fill'?settings.fillRange==='region'?'fill':settings.fillRange:settings.range==='whole'?'stroke':'section',settings.erase?undefined:settings.color) }
    catch(error){setNotice(error instanceof Error?error.message:'paint.invalid');return false}
    if(!game.designToolsAvailable(doc)){setNotice('coating.locked');return false}
    if(settings.selectedOnly&&!st.selection.length){setNotice('paint.editor.needSelection');return false}
    if(settings.target==='fill') {
      const child=childAt(p)
      if(child){st.select([child.id]);setMark({...blank(),child:child.id});setNotice('paint.editor.childHint');return false}
      if(settings.fillRange==='band'||settings.fillRange==='confluence'){
        if(!shapedFill(p,settings)||!allowed(p,settings)){setNotice(settings.fillRange==='confluence'?'paint.editor.noConfluence':'paint.editor.noBand');return false}
      }else{
        if(!geometry){setNotice(st.paintStatus==='pending'?'paint.editor.pending':st.paintStatus==='limit'?'paint.editor.limit':'paint.editor.error');return false}
        if(!faceAt(geometry,p)||!allowed(p,settings)){setNotice('paint.editor.open');return false}
      }
    }else if(!hitStroke(p,settings)){setNotice('paint.editor.noStroke');return false}
    const current:PaintDrag={base:doc,settings:{...settings},visited:new Set(),start:p,last:p,moved:false}
    if(settings.target==='stroke'&&settings.range==='range') {
      current.travel=paintPoints(p,settings,false).flatMap((q,index)=>{
        const raw=hitStroke(q,settings),hit=raw&&settings.sourceSnap?snapStrokeSource(analysis,raw,ppu):raw;return hit?[{hit,at:hit.at,to:hit.at,index}]:[]
      })
    }
    drag.current=current;st.snapshot()
    try { if(!current.travel)apply(p,current) }
    catch(error){setNotice(error instanceof Error?error.message:'paint.invalid');st.live(current.base);st.commit(current.base);drag.current=undefined;return false}
    return true
  }
  const move=(p:V2,alt=false)=>{
    const current=drag.current
    if(!current){hover(p,alt);return}
    try{
      current.moved ||= dist(p,current.start)>3/ppu
      if(current.travel) {
        let next=current.base
        const out=blank(),points=paintPoints(p,current.settings,false)
        current.travel.forEach(travel=>{
          const q=points[travel.index]??p,raw=strokeAt(current.base,q,Infinity,new Set([travel.hit.id])),hit=raw&&current.settings.sourceSnap?snapStrokeSource(analysis,raw,ppu):raw
          if(!hit)return
          const closed=closedPaintPath(travel.hit.path.shape)
          travel.to=nearestTravel(travel.to,hit.at,closed)
          const ranges=travelRanges(travel.at,travel.to)
          next=editStroke(next,[travel.hit.id],ranges.map(([from,to])=>({from,to})),current.settings.erase?undefined:current.settings.color,current.settings.strength)
          out.strokes.push(...ranges.map(([from,to])=>strokeRangePath(next,travel.hit.id,from,to)))
          out.pins.push(pointForHit(travel.hit),pointForHit(hit))
        })
        useStudio.getState().live(next);setMark(out)
      }else{
        const steps=Math.min(96,Math.max(1,Math.ceil(dist(current.last,p)*ppu/6)))
        for(let i=1;i<=steps;i++)apply({x:current.last.x+(p.x-current.last.x)*i/steps,y:current.last.y+(p.y-current.last.y)*i/steps},current)
      }
      current.last=p
    }catch(error){setNotice(error instanceof Error?error.message:'paint.invalid');useStudio.getState().live(current.base);useStudio.getState().commit(current.base);drag.current=undefined}
  }
  const end=()=>{
    const current=drag.current
    if(!current)return
    try{if(current.travel&&!current.moved){current.settings.range='section';apply(current.last,current)}}
    catch(error){setNotice(error instanceof Error?error.message:'paint.invalid');useStudio.getState().live(current.base)}
    useStudio.getState().commit(useStudio.getState().doc);drag.current=undefined
  }
  const cancel=()=>{drag.current=undefined;setMark(blank())}
  useEffect(()=>{setMark(blank());setNotice(undefined)},[enabled,settings.mode,settings.target,settings.color,settings.erase,settings.fillRange,settings.fusionWidth,geometry])
  return {mark,notice,hover,down,move,end,cancel,active:enabled}
}
const pointForHit=(hit:StrokeHit)=>hit.path.curve.t==='circle'?{x:hit.path.curve.c.x+hit.path.curve.r*Math.cos(hit.t*Math.PI*2),y:hit.path.curve.c.y+hit.path.curve.r*Math.sin(hit.t*Math.PI*2)}
  :hit.path.curve.t==='seg'?{x:hit.path.curve.a.x+(hit.path.curve.b.x-hit.path.curve.a.x)*hit.t,y:hit.path.curve.a.y+(hit.path.curve.b.y-hit.path.curve.a.y)*hit.t}:{x:0,y:0}
