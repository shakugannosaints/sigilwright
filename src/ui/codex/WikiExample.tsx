import {SigilVector} from '../sigil/render'
import { useMemo,useState,type ReactNode } from 'react'
import { t } from '../../i18n'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'
import { GlossaryText } from '../kit/Tip'
import { exampleDrawing, referenceExamples, type ReferenceExample } from './referenceExamples'

function Drawing({example,counter}:{example:ReferenceExample;counter:boolean}){
  const {doc,dependency}=useMemo(()=>exampleDrawing(example,counter),[example,counter])
  return <div role="img" aria-label={t(counter?'wiki.example.counter':'wiki.example.reference')+' · '+t(example.note)} data-wiki-diagram={example.id}><SigilVector doc={doc} size={220} drawingLookup={()=>dependency}/></div>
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
      <p>{t('wiki.example.planarMethod')}</p>
      {example.dependency&&<><p>{t('wiki.example.dependency')}</p>{code(example.dependency)}<p>{t('wiki.example.dependencyId')}</p></>}
      {code(example.script)}
      {example.ley&&<div className="wiki-table-wrap"><table className="wiki-table"><thead><tr><th>{t('wiki.example.node')}</th><th>X</th><th>Y</th></tr></thead><tbody>{example.ley.points.map(p=><tr key={p.id}><td>{p.id}</td><td>{Number(p.x.toFixed(6))}</td><td>{Number(p.y.toFixed(6))}</td></tr>)}</tbody></table></div>}
      {example.setup&&<p><GlossaryText>{t(example.setup)}</GlossaryText></p>}
      {example.counter&&<><p>{t('wiki.example.counterMethod')}</p>{code(example.counter)}</>}
      </>}
    </details>
  </section>
}
