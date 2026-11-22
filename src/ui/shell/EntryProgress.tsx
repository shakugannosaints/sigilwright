import { useEffect, useState } from 'react'
import { fmtDuration, t, useLocale } from '../../i18n'
import { cancelSaveLoading, enterPreparedGame, skipOfflineSettlement, type EntryProgress as Progress } from '../runtime'
import { useUI } from '../store'
import { Shell } from './Modals'
import { desktop } from '../desktop'
import './entryProgress.css'

export function EntryProgress({ progress }: { progress:Progress }) {
  useLocale()
  const [now,setNow]=useState(Date.now())
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer)},[])
  const back=()=>{cancelSaveLoading();useUI.setState({view:'title',modal:null})}
  return <Shell title={t('save.entry.title')} onClose={back} acknowledgeOnly>
    <p role="status">{t(`save.entry.${progress.phase}`)}</p>
    {progress.phase==='offline'&&<>
      <progress className="entry-progress" max={Math.max(1,progress.total)} value={progress.done} aria-label={t('save.entry.offline')}/>
      <p className="mono">{t('save.entry.amount',{done:fmtDuration(progress.done*1000),total:fmtDuration(progress.total*1000)})}</p>
    </>}
    {progress.phase!=='error'&&<p className="dim">{t('save.entry.wait',{time:fmtDuration(Math.max(0,now-progress.startedAt))})}</p>}
    <p className="dim">{t(desktop ? 'desktop.entryHelp' : 'save.entry.help')}</p>
    {(progress.phase==='analysis'||progress.phase==='offline')&&<p className="dim">{t('save.entry.skip.help')}</p>}
    {progress.detail&&<details><summary>{t('save.damaged.cause')}</summary><code>{progress.detail}</code></details>}
    <div className="entry-actions">
      {progress.phase==='error'&&<button className="btn primary" onClick={()=>void enterPreparedGame()}>{t('save.retry')}</button>}
      {progress.phase==='error'&&<button className="btn ghost" onClick={()=>{cancelSaveLoading();useUI.getState().setModal({kind:'save-recovery'})}}>{t('save.recovery.title')}</button>}
      {(progress.phase==='analysis'||progress.phase==='offline')&&<button className="btn primary" disabled={progress.skipRequested} onClick={skipOfflineSettlement}>{t(progress.skipRequested?'save.entry.skipping':'save.entry.skip')}</button>}
      <button className="btn ghost" onClick={back}>{t('save.entry.back')}</button>
    </div>
  </Shell>
}
