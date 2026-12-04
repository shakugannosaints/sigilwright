import { useEffect, useState } from 'react'
import { fmtDuration, t, useLocale } from '../../i18n'
import { cancelSaveLoading, enterPreparedGame, skipOfflineSettlement, type EntryProgress as Progress } from '../runtime'
import { useUI } from '../store'
import { Shell } from './Modals'
import { Tip } from '../kit/Tip'
import { desktop } from '../desktop'
import './entryProgress.css'

export function EntryProgress({ progress }: { progress:Progress }) {
  useLocale()
  const [now,setNow]=useState(Date.now())
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer)},[])
  const backHelp=t(desktop ? 'desktop.entryHelp' : 'save.entry.help')
  const back=()=>{cancelSaveLoading();useUI.setState({view:'title',modal:null})}
  return <Shell title={t('save.entry.title')} onClose={back} acknowledgeOnly>
    <p role="status">{t(`save.entry.${progress.phase}`)}</p>
    {progress.phase==='offline'&&<>
      <progress className="entry-progress" max={Math.max(1,progress.total)} value={progress.done} aria-label={t('save.entry.offline')}/>
      <p className="mono">{t('save.entry.amount',{done:fmtDuration(progress.done*1000),total:fmtDuration(progress.total*1000)})}</p>
    </>}
    {progress.phase!=='error'&&<p className="dim">{t('save.entry.wait',{time:fmtDuration(Math.max(0,now-progress.startedAt))})}</p>}
    {progress.detail&&<details><summary>{t('save.damaged.cause')}</summary><code>{progress.detail}</code></details>}
    <div className="entry-actions">
      {progress.phase==='error'&&<button className="btn primary" onClick={()=>void enterPreparedGame()}>{t('save.retry')}</button>}
      {progress.phase==='error'&&<button className="btn ghost" onClick={()=>{cancelSaveLoading();useUI.getState().setModal({kind:'save-recovery'})}}>{t('save.recovery.title')}</button>}
      {(progress.phase==='analysis'||progress.phase==='offline')&&<Tip content={t('save.entry.skip.help')}>
        <button className="btn primary" aria-description={t('save.entry.skip.help')} disabled={progress.skipRequested} onClick={skipOfflineSettlement}>{t(progress.skipRequested?'save.entry.skipping':'save.entry.skip')}</button>
      </Tip>}
      <Tip content={backHelp}><button className="btn ghost" aria-description={backHelp} onClick={back}>{t('save.entry.back')}</button></Tip>
    </div>
  </Shell>
}
