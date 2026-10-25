import {SigilVector} from '../sigil/render'
import { useMemo,type ReactNode } from 'react'
import { t } from '../../i18n'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'
import { GlossaryText } from '../kit/Tip'
import { exampleDrawing, referenceExamples, type ReferenceExample } from './referenceExamples'
import { ExampleReveal } from './ExampleReveal'
import { WikiCode } from './WikiCode'
import { exportLeyLines } from '../../core/ley/share'
import { LEY_RADIUS, strokePath } from '../../core/ley/geometry'

function PlanarDrawing({example,counter}:{example:ReferenceExample;counter:boolean}){
  const {doc,dependency}=useMemo(()=>exampleDrawing(example,counter),[example,counter])
  return <div role="img" aria-label={t(counter?'wiki.example.counter':'wiki.example.reference')+' · '+t(example.note)} data-wiki-diagram={example.id}><SigilVector doc={doc} size={220} drawingLookup={()=>dependency}/></div>
}
function Drawing({example,counter}:{example:ReferenceExample;counter:boolean}){
  if(!example.ley)return <PlanarDrawing example={example} counter={counter}/>
  return <svg className="wiki-ley-reference" viewBox="-1.08 -1.08 2.16 2.16" width={260} height={260} role="img" aria-label={t(example.note)} data-wiki-diagram={example.id}>
    <circle className="ward" r={1}/>
    <g transform="scale(1,-1)">{example.ley.lines.map(l=><path key={l.id} d={strokePath(l)}/>)}{example.ley.points.map(p=><circle key={p.id} cx={p.x} cy={p.y} r={LEY_RADIUS}/>)}</g>
    {example.ley.points.map(p=><text key={p.id} x={p.x} y={-p.y}>{p.id}</text>)}
  </svg>
}
export function WikiExample({id,code}:{id:string;code:(value:string)=>ReactNode}){
  const example=referenceExamples().find(e=>e.id===id)
  if(!example)return null
  return <section className="wiki-example" data-wiki-example={id} data-wiki-search-text={t(example.note)}>
    <ExampleReveal key={id} id={id}>{()=> <WikiExampleContent example={example} code={code}/>}</ExampleReveal>
  </section>
}
/** Confirmed content is separate so even command parsing waits for the disclosure. */
export function WikiExampleContent({example,code}:{example:ReferenceExample;code:(value:string)=>ReactNode}){
  const previews=useSigilPreviews()
  return <>
    <div className="wiki-example-figures">
      <figure>{previews?<Drawing example={example} counter={false}/>:<PreviewPlaceholder size={180}/>}<figcaption>{t('wiki.example.reference')}</figcaption></figure>
      {example.counter&&<figure>{previews?<Drawing example={example} counter/>:<PreviewPlaceholder size={180}/>}<figcaption>{t('wiki.example.counter')}</figcaption></figure>}
    </div>
    <p><GlossaryText>{t(example.note)}</GlossaryText></p>
      {example.ley&&<><p>{t('wiki.example.leyShare')}</p><div data-wiki-ley-share><WikiCode title={t('wiki.example.leyCode')} value={exportLeyLines(example.ley.lines)}/></div><div className="wiki-table-wrap"><table className="wiki-table"><thead><tr><th>{t('wiki.example.node')}</th><th>X</th><th>Y</th></tr></thead><tbody>{example.ley.points.map(p=><tr key={p.id}><td>{p.id}</td><td>{Number(p.x.toFixed(6))}</td><td>{Number(p.y.toFixed(6))}</td></tr>)}</tbody></table></div></>}
      <h4>{t(example.ley?'wiki.example.leySchematic':'wiki.example.method')}</h4>
      <p>{t('wiki.example.planarMethod')}</p>
      {example.dependency&&<><p>{t('wiki.example.dependency')}</p>{code(example.dependency)}<p>{t('wiki.example.dependencyId')}</p></>}
      {code(example.script)}
      {example.setup&&<p><GlossaryText>{t(example.setup)}</GlossaryText></p>}
      {example.counter&&<><p>{t('wiki.example.counterMethod')}</p>{code(example.counter)}</>}
  </>
}
