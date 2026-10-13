import { useMemo } from 'react'
import type { SigilDoc } from '../../core/sigil/types'
import { spatialDrawing, spatialProjection } from '../../core/spatial/drawing'
export function SpatialThumb({doc,size=64,className,lookup,version}: {doc:SigilDoc;size?:number;className?:string;lookup?:(id:string)=>SigilDoc|undefined;version?:string}) {
  const drawing=useMemo(()=>spatialDrawing(doc,lookup),[doc,lookup,version])
  return <svg className={className} width={size} height={size} viewBox="-1.12 -1.12 2.24 2.24" aria-hidden>
    <circle r="1" fill="none" stroke="var(--gold)" strokeWidth=".006" opacity=".35"/>
    <g fill="none" stroke="var(--ink)" strokeWidth=".009" strokeLinecap="round">
      {drawing.paths.map(p=><polyline key={p.id} stroke={p.color} points={p.points.map(q=>{const s=spatialProjection(q);return `${s.x},${-s.y}`}).join(' ')} opacity={p.guide?.25:.8}/>)}
      {drawing.spheres.map(s=>{const c=spatialProjection(s.c);return <g key={s.id} stroke="var(--ley)" opacity=".55"><circle cx={c.x} cy={-c.y} r={s.r}/><ellipse cx={c.x} cy={-c.y} rx={s.r} ry={s.r*.32}/></g>})}
    </g>
  </svg>
}
