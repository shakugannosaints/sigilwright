import { useState } from 'react'
import { DimensionSteps } from './DimensionSteps'
import { DIMENSION_CHAPTERS,dimensionChapter } from '../../core/spatial/chapter'
import { SPATIAL_EXPLORATIONS } from '../../core/spatial/exploration'
import { t,useLocale } from '../../i18n'
import { game,saveNow } from '../runtime'
import { useGameChange,useTicker,useUI } from '../store'
import { Icon } from '../kit/Icon'
import { Tip,TipBody } from '../kit/Tip'
import './dimension.css'
export function DimensionPanel({onPick}:{onPick:(id:string)=>void}) {
  useLocale();useGameChange();useTicker(2)
  const current=Math.max(1,dimensionChapter(game.state)),[chapter,setChapter]=useState<number>(),[catalog,setCatalog]=useState(false),[replay,setReplay]=useState(false)
  const shown=chapter??current,c=DIMENSION_CHAPTERS[shown-1],p=game.state.dimensionProgress,done=p.practices[c.practice]!==undefined
  const study='r.dimension.'+c.id,next=c.next&&'r.dimension.'+c.next
  return <section className="dimension-panel">
    <div className="dimension-panel-title"><span className="eyebrow">{t('dimension.book')}</span><button className="btn sm ghost" onClick={()=>setCatalog(v=>!v)}>{t(catalog?'dimension.project':'dimension.exploration')}</button></div>
    <div className="dimension-chapters" aria-label={t('dimension.chapters')}>{DIMENSION_CHAPTERS.map((x,i)=><Tip key={x.id} content={<TipBody title={t('rs.dimension.'+x.id)} body={t('dimension.question.'+x.id)}/>}><button className={'btn sm '+(shown===i+1?'primary':'ghost')} aria-pressed={shown===i+1} onClick={()=>setChapter(i+1)}><span className="mono">{i+1}</span>{p.practices[x.practice]!==undefined&&<Icon name="check" size={12}/>}</button></Tip>)}</div>
    {catalog?<div className="dimension-catalog">{SPATIAL_EXPLORATIONS.filter(x=>x.chapter<=shown).map(x=><details key={x.id} className={p.discoveries[x.id]!==undefined?'found':''}><summary>{p.discoveries[x.id]!==undefined?'◆':'◇'} {t('dimension.explore.'+x.id)}</summary><p>{t('dimension.explore.'+x.id+'.desc')}</p>{'research' in x&&<button className="btn ghost sm" onClick={()=>onPick('r.dimension.'+x.research)}>{t('rs.dimension.'+x.research)}</button>}</details>)}</div>:<>
      <h3 className="serif">{shown} · {t('rs.dimension.'+c.id)}</h3><p>{t('dimension.question.'+c.id)}</p>
      <div className={'dimension-practice '+(done?'done':'')}><Icon name={done?'check':'goal'} size={15}/><span>{t('dimension.practice.'+c.practice)}</span></div>
      <p className="dim">{t('dimension.practice.'+c.practice+'.help')}</p>
      <DimensionSteps chapter={shown} onPick={onPick}/>
      <div className="dimension-actions"><button className="btn primary sm" onClick={()=>{if(!game.hasResearch(study))onPick(study);else useUI.getState().setView('world')}}>{t(!game.hasResearch(study)?'dimension.research':'nav.world')}</button>{next&&done&&<button className="btn ghost sm" onClick={()=>onPick(next)}>{t('dimension.next')}</button>}</div>
      {(replay||!done)&&<details className="dimension-lesson" open={!p.guideDone.includes(c.lesson)}><summary>{t('dimension.lesson.'+c.lesson)}</summary><p>{t('dimension.lesson.'+c.lesson+'.body')}</p><button className="btn ghost sm" onClick={()=>useUI.getState().setView('world')}>{t('dimension.diagnose')}</button></details>}
      <button className="btn ghost sm" onClick={()=>setReplay(v=>!v)}>{t('dimension.review')}</button>
      {game.state.flags['dimension.ending']===1&&<button className="btn primary sm" onClick={()=>useUI.getState().setModal({kind:'world-ending'})}>{t('dimension.ending.title')}</button>}
      {!game.hasResearch('r.dimension.entry')&&game.researchReady('r.dimension.entry')&&<button className="btn primary" onClick={()=>{game.research('r.dimension.entry');saveNow();useUI.getState().setView('world')}}>{t('dimension.enter')}</button>}
    </>}
  </section>
}
