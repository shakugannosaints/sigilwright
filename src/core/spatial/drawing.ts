import { R } from '../registry'
import type { SigilDoc } from '../sigil/types'
import { add3, center3, circlePoints, cross3, rotate3, scale3, transform3, v3 } from './math'
import { resolveSpatial } from './ops'
import { solidGeometry } from './solids'
import { isSpatial, type SpatialPath, type SpatialSphere, type V3 } from './types'
import { shapePaths,pathPoint } from '../ink/paths'
import { pigmentRGB } from '../ink/pigment'
import { resolveDoc } from '../sigil/ops'
import { localPaintGeometry } from '../paint/geometry'
import { ELEMENT_COLORS } from '../elements'

/** Finite drawing adapter. It never analyses, unlocks tools, produces resources or changes a document. */
export function spatialDrawing(doc:SigilDoc,lookup:(id:string)=>SigilDoc|undefined=()=>undefined,options:{points?:number;depth?:number;circleSegments?:number;nativePlanar?:boolean}={}):{paths:SpatialPath[];spheres:SpatialSphere[]} {
  const paths:SpatialPath[]=[],spheres:SpatialSphere[]=[],active=new Set<string>();let budget=Math.max(0,options.points??131072)
  const maxDepth=options.depth??10,circleSegments=options.circleSegments??64
  const add=(id:string,points:V3[],guide=false,closed=false,owner=id,color?:string,opacity?:number)=>{budget-=points.length;if(budget>=0&&points.every(p=>[p.x,p.y,p.z].every(x=>Number.isFinite(x)&&Math.abs(x)<100)))paths.push({id,ids:[owner],points,guide,closed,color,opacity})}
  const visit=(body:SigilDoc,map:(p:V3)=>V3,scale:number,prefix:string,depth:number,owner?:string,guide=false)=>{
    if(depth>maxDepth||budget<=0)return
    // Semantic profiles are display-only here; camera detail never affects the economic pass.
    for (const s of (body.paint?.bands.length || body.shapes.some(s=>s.paint?.length) || body.spatial?.objects.some(o=>o.paint?.length) ? localPaintGeometry(body).strokes : [])) {
      const id=prefix+s.ids[0],root=owner??id,color=ELEMENT_COLORS[s.color],opacity=.25+.75*s.strength
      if(s.kind==='sphere'){spheres.push({id:id+'/paint',c:map(s.origin),r:s.radius!*scale,ids:[root],color,opacity:.12*opacity});continue}
      const n=s.kind==='circle'?Math.max(2,Math.ceil((s.to-s.from)*circleSegments)):1,w=s.n?cross3(s.n,s.u):v3()
      const ps=Array.from({length:n+1},(_,i)=>{const t=s.from+(s.to-s.from)*i/n;return map(s.kind==='circle'?add3(s.origin,scale3(add3(scale3(s.u,Math.cos(t*Math.PI*2)),scale3(w,Math.sin(t*Math.PI*2))),s.radius!)):add3(s.origin,scale3(s.u,t)))})
      add(id+'/paint',ps,guide,false,root,color,opacity)
    }
    if(!isSpatial(body)) {
      for(const s of resolveDoc(body).shapes) {
        if(budget<=0)break
        if(s.prim==='sub') {
          if(options.nativePlanar)add(`${prefix}${s.id}/boundary`,circlePoints({c:v3(s.p.cx,s.p.cy),r:s.p.r,n:v3(0,0,1)},circleSegments).map(map),guide||s.guide,true,owner)
          const id=`d${s.p.did}`,child=lookup(id);if(!child||active.has(id))continue
          active.add(id);visit(child,p=>map(add3(v3(s.p.cx,s.p.cy,0),scale3(rotate3(options.nativePlanar?v3(p.x,p.y*(s.p.w===-1?-1:1),p.z):p,{rz:s.p.rot??0}),s.p.r))),scale*s.p.r,`${prefix}${s.id}/`,depth+1,owner,guide||s.guide);active.delete(id);continue
        }
        const g=R.primitives.get(s.prim)?.geom(s.p);if(!g)continue
        for(const [i,c] of g.curves.entries()) {
          if(budget<=0)break
          const ps=c.t==='circle'?circlePoints({c:v3(c.c.x,c.c.y,0),r:c.r,n:v3(0,0,1)},circleSegments):c.t==='seg'?[v3(c.a.x,c.a.y,0),v3(c.b.x,c.b.y,0)]:[v3(c.o.x,c.o.y,0),v3(c.o.x+c.d.x*2,c.o.y+c.d.y*2,0)]
          add(`${prefix}${s.id}/${i}`,ps.map(map),guide||s.guide,c.t==='circle',owner)
        }
        // Historical bands are presentation only. Sampling here never reaches the analyzer.
        for(const [b,band]of (guide||s.paint!==undefined?[]:s.ink??[]).entries())for(const [i,path]of shapePaths(s).entries()) {
          if(budget<=0)break
          const lo=Math.max(band.from,path.offset/path.total),hi=Math.min(band.to,(path.offset+path.length)/path.total);if(!(hi>lo))continue
          const from=(lo*path.total-path.offset)/path.length,to=(hi*path.total-path.offset)/path.length,n=path.curve.t==='circle'?Math.max(2,Math.ceil((to-from)*64)):1
          const ps=Array.from({length:n+1},(_,i)=>{const p=pathPoint(path,from+(to-from)*i/n);return map(v3(p.x,p.y))})
          add(`${prefix}${s.id}/color/${b}/${i}`,ps,false,false,owner,`rgb(${pigmentRGB(band.amounts).map(Math.round).join(',')})`)
        }
      }
      return
    }
    for(const o of resolveSpatial(body).objects) {
      if(budget<=0)break
      const id=`${prefix}${o.id}`,p=o.p,root=owner??id
      if(o.kind==='reference'||o.kind==='planar') {
        const key=`d${p.did}`,child=lookup(key);if(!child||active.has(key)||depth>=maxDepth)continue
        active.add(key);visit(child,q=>map(transform3(q,p)),scale*(p.scale??1),`${id}/`,depth+1,root,guide||o.guide);active.delete(key);continue
      }
      if(o.kind==='sphere'){const c=map(center3(p)),r=p.r*scale;if([c.x,c.y,c.z,r].every(x=>Number.isFinite(x)&&Math.abs(x)<100))spheres.push({id,c,r,ids:[root]});continue}
      if(o.kind==='plane'){add(id,[v3(-.3,-.3),v3(.3,-.3),v3(.3,.3),v3(-.3,.3),v3(-.3,-.3)].map(q=>map(add3(center3(p),rotate3(q,p)))),true,true,root);continue}
      if(o.kind==='circle'){add(id,circlePoints({c:center3(p),r:p.r,n:rotate3(v3(0,0,1),p)},circleSegments).map(map),guide||o.guide,true,root);continue}
      if(o.kind==='point'){add(id,[map(center3(p))],guide||o.guide,false,root);continue}
      if(o.kind==='segment'){add(id,[v3(p.ax,p.ay,p.az),v3(p.bx,p.by,p.bz)].map(map),guide||o.guide,false,root);continue}
      if(o.kind==='solid'&&o.solid){const g=solidGeometry(o.solid),vs=g.vertices.map(q=>map(add3(center3(p),rotate3(scale3(q,p.r),p))))
        for(const [i,[a,b]] of g.edges.entries())add(`${id}/e${i}`,[vs[a],vs[b]],guide||o.guide,false,root)
      }
    }
  }
  visit(doc,p=>p,1,'',0);return {paths,spheres}
}
export const spatialProjection=(p:V3)=>({x:(p.x-p.y)/Math.sqrt(2),y:p.z*Math.sqrt(2/3)-(p.x+p.y)/Math.sqrt(6)})
