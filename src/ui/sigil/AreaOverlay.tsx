import { useId, type ReactNode } from 'react'
import { resolveFill } from '../../core/paint/areas'
import { ELEMENT_COLORS } from '../../core/elements'
import { fillStrength } from './paintFinish'
import type { SigilDoc } from '../../core/sigil/types'
import { SIGIL_APPEARANCE as A } from './appearance'

export const AREA_OPACITY = A.areaOpacity
/** Composite one local color layer, then apply opacity once. Replacement must
 * not mix colors; erasure must not clear geometry or a parent's color layer. */
export function AreaOverlay({doc,opacity=1,paper=false}:{doc:SigilDoc;opacity?:number;paper?:boolean}) {
  const prefix='area'+useId().replace(/[^a-zA-Z0-9]/g,'')
  let content:ReactNode[]=[]
  const masks:ReactNode[]=[]
  const span=(doc.areaPaint?.fills??[]).reduce((n,f)=>resolveFill(doc,f).points.reduce((n,loop)=>loop.reduce((n,p)=>Math.max(n,Math.abs(p.x)+2,Math.abs(p.y)+2),n),n),4)
  for(const f of doc.areaPaint?.fills??[]) {
    const {d}=resolveFill(doc,f)
    if(!f.color||f.strength<1) {
      const id=prefix+'-'+f.id
      masks.push(<mask key={id} id={id} maskUnits="userSpaceOnUse" x={-span} y={-span} width={2*span} height={2*span} style={{maskType:'luminance'}}>
        <rect x={-span} y={-span} width={2*span} height={2*span} fill="white"/><path d={d} fill="black" fillRule="evenodd" stroke="none"/>
      </mask>)
      content=[<g key={'erase'+f.id} mask={`url(#${id})`}>{content}</g>]
    }
    if(f.color)content.push(<path key={f.id} data-fill={f.id} d={d} fill={ELEMENT_COLORS[f.color]} fillOpacity={fillStrength(f.strength, paper)} fillRule="evenodd" stroke="none" />)
  }
  return <g data-area-overlay pointerEvents="none" opacity={AREA_OPACITY*opacity}><defs>{masks}</defs>{content}</g>
}
