import { useMemo,useState,type ReactNode } from 'react'
import { spatialDrawing, spatialProjection } from '../../core/spatial/drawing'
import { isSpatial } from '../../core/spatial/types'
import { t } from '../../i18n'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'
import { GlossaryText } from '../kit/Tip'
import { exampleDrawing, referenceExamples, type ReferenceExample } from './referenceExamples'
import { AreaOverlay } from '../sigil/AreaOverlay'

function Drawing({example,counter}:{example:ReferenceExample;counter:boolean}){
  const drawing=useMemo(()=>{
    const {doc,dependency}=exampleDrawing(example,counter)
    return {doc,...spatialDrawing(doc,()=>dependency,{nativePlanar:true,points:20000,circleSegments:96})}
  },[example,counter])
  const project=(p:{x:number;y:number;z:number})=>isSpatial(drawing.doc)?spatialProjection(p):p
  // The adapter emits paint before bare geometry; paint must be drawn on top.
  const paths=[...drawing.paths].sort((a,b)=>Number(!!a.color)-Number(!!b.color))
  const spheres=[...drawing.spheres].sort((a,b)=>Number(!!a.color)-Number(!!b.color))
  return <svg viewBox="-1.15 -1.15 2.3 2.3" role="img" aria-label={t(counter?'wiki.example.counter':'wiki.example.reference')+' · '+t(example.note)} data-wiki-diagram={example.id}>
    {!isSpatial(drawing.doc)&&<g transform="scale(1,-1)"><AreaOverlay doc={drawing.doc}/></g>}
    <circle r="1" fill="none" stroke="var(--text-2)" strokeWidth=".008" strokeDasharray=".025 .035" opacity=".4"/>
    <g fill="none" stroke={counter?'var(--fire)':'var(--gold)'} strokeWidth=".012" strokeLinecap="round" strokeLinejoin="round">
      {paths.map((path,i)=><polyline key={i} points={path.points.map(p=>{const q=project(p);return q.x+','+-q.y}).join(' ')} stroke={path.color} opacity={path.opacity??(path.guide?.4:.9)} strokeDasharray={path.guide?'.03 .025':undefined}/>)}
      {spheres.map(s=>{const c=project(s.c);return <g key={s.id} stroke={s.color??'var(--ley)'} opacity={s.opacity??.65}><circle cx={c.x} cy={-c.y} r={s.r}/><ellipse cx={c.x} cy={-c.y} rx={s.r} ry={s.r*.28} strokeDasharray=".02 .03"/></g>})}
    </g>
    {isSpatial(drawing.doc)&&drawing.doc.spatial.objects.filter(o=>o.kind==='point').map(o=>{const q=project({x:o.p.x,y:o.p.y,z:o.p.z});return <circle key={o.id} cx={q.x} cy={-q.y} r=".02" fill="var(--ley)"/>})}
    {drawing.doc.ins?.text&&<text x="0" y="1.08" textAnchor="middle" fill="var(--gold)" fontSize=".1" fontFamily="monospace">{drawing.doc.ins.text}</text>}
    {example.ley?.points.map(p=><text key={p.id} x={p.x+.025} y={-p.y-.025} fill="var(--text-0)" fontSize=".07">{p.id}</text>)}
    {isSpatial(drawing.doc)&&<text x="-.98" y="1.04" fill="var(--text-2)" fontSize=".08">X ↘ · Y ↙ · Z ↑</text>}
  </svg>
}
export function WikiExample({id,code}:{id:string;code:(value:string)=>ReactNode}){
  const previews=useSigilPreviews(),example=referenceExamples().find(e=>e.id===id),[methodOpen,setMethodOpen]=useState(false)
  if(!example)return null
  return <section className="wiki-example" data-wiki-example={id}>
    <div className="wiki-example-figures">
      <figure>{previews?<Drawing example={example} counter={false}/>:<PreviewPlaceholder size={180}/>}<figcaption>{t('wiki.example.reference')}</figcaption></figure>
      {example.counter&&<figure>{previews?<Drawing example={example} counter/>:<PreviewPlaceholder size={180}/>}<figcaption>{t('wiki.example.counter')}</figcaption></figure>}
    </div>
    <p><GlossaryText>{t(example.note)}</GlossaryText></p>
    <details className="wiki-example-method" onToggle={e=>setMethodOpen(e.currentTarget.open)}><summary>{t('wiki.example.method')}</summary>
      {methodOpen&&<>
      <p>{t(example.dimension===3?'wiki.example.spatialMethod':'wiki.example.planarMethod')}</p>
      {example.dependency&&<><p>{t('wiki.example.dependency')}</p>{code(example.dependency)}<p>{t('wiki.example.dependencyId')}</p></>}
      {code(example.script)}
      {example.ley&&<div className="wiki-table-wrap"><table className="wiki-table"><thead><tr><th>{t('wiki.example.node')}</th><th>X</th><th>Y</th></tr></thead><tbody>{example.ley.points.map(p=><tr key={p.id}><td>{p.id}</td><td>{Number(p.x.toFixed(6))}</td><td>{Number(p.y.toFixed(6))}</td></tr>)}</tbody></table></div>}
      {example.setup&&<p><GlossaryText>{t(example.setup)}</GlossaryText></p>}
      {example.counter&&<><p>{t('wiki.example.counterMethod')}</p>{code(example.counter)}</>}
      </>}
    </details>
  </section>
}
