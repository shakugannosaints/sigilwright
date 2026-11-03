import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { t, useLocale } from '../../i18n'
import { exportSave } from '../../core/save/save'
import type { SaveSlotId } from '../../core/save/slots'
import { activeSaveSlot, cancelSaveLoading, canPlaySave, game, onSaveStatusChanged, rawSaveBackup, retrySave, saveStatus } from '../runtime'
import { useUI } from '../store'
import { downloadText } from '../kit/download'
import './saveSlots.css'
import { Icon } from '../kit/Icon'

function statusText(status: ReturnType<typeof saveStatus>) {
  return t(status.phase==='saved'&&!status.lastSaved?'save.status.empty':`save.status.${status.phase}`)+
    (status.lastSaved>0?` · ${t('save.status.last',{time:new Date(status.lastSaved).toLocaleTimeString('zh-CN')})}`:'')
}

export function SaveStatusButton() {
  useLocale()
  const status = useSyncExternalStore(onSaveStatusChanged, saveStatus)
  const label=statusText(status)+(status.phase==='saving'?` · ${t('save.status.pending')}`:'')
  return <button className="btn ghost icon save-status-button" data-save-phase={status.phase} aria-label={label} title={label}
    onClick={() => useUI.getState().setModal({ kind: 'settings', tab: 'save' })}><Icon name="save" size={17} /></button>
}

/** Detailed write confirmation is available from the stable save entry. */
export function SaveStatusDetails() {
  useLocale()
  const status=useSyncExternalStore(onSaveStatusChanged,saveStatus)
  return <div className="save-status-details">
    <p>{statusText(status)}</p>
    {status.phase==='saving'&&<><p className="save-health-note">{t('save.status.pending')}</p><button className="btn ghost sm" onClick={()=>downloadText(exportSave(game.state),`sigilwright-save-${activeSaveSlot()}-${Date.now()}.txt`)}>{t('save.backup.current')}</button></>}
  </div>
}

export async function downloadRawSave(id:SaveSlotId):Promise<boolean> {
  const backup=await rawSaveBackup(id)
  downloadText(JSON.stringify(backup,null,2),`sigilwright-recovery-slot${id}-${Date.now()}.json`)
  return (backup.database as {available:boolean}).available && !Object.keys(backup.errors).length
}

/** Kept outside gameplay views so startup and later write failures remain visible. */
export function SaveStatusBar() {
  useLocale()
  const status=useSyncExternalStore(onSaveStatusChanged,saveStatus)
  const [busy,setBusy]=useState(false)
  const manage=useUI(s=>s.setModal)
  const modal=useUI(s=>s.modal),shown=useRef(''),slot=activeSaveSlot()
  useEffect(()=>{
    if(status.phase!=='blocked'){shown.current='';return}
    const key=`${slot}:${status.detail}`
    if(modal?.kind==='save-recovery'){shown.current=key;return}
    if(!modal&&shown.current!==key){shown.current=key;manage({kind:'save-recovery'})}
  },[status.phase,status.detail,slot,modal,manage])
  const warn=status.phase==='error'||status.phase==='blocked'
  const pending=status.phase==='saving'
  // Ordinary writes use the fixed-size entry. Only recovery/loading states
  // occupy shell space; journal acknowledgement must not flash a new row.
  if(status.phase==='saved'||status.phase==='journal'||pending)return null
  return <div className={`save-health ${warn?'warn':''}`} role={warn?'alert':'status'}>
    <span>{statusText(status)}</span>
    {warn&&status.detail&&<details className="save-health-cause"><summary>{t('save.damaged.cause')}</summary><code>{status.detail}</code></details>}
    <span className="spacer" />
    {(status.phase==='loading'||status.phase==='preparing')&&<button className="btn ghost sm" onClick={cancelSaveLoading}>{t('save.load.cancel')}</button>}
    {warn&&canPlaySave()&&<button className="btn ghost sm" onClick={()=>downloadText(exportSave(game.state),`sigilwright-save-${activeSaveSlot()}-${Date.now()}.txt`)}>{t('save.backup.current')}</button>}
    {warn&&<button className="btn ghost sm" disabled={busy} onClick={async()=>{setBusy(true);try {await retrySave()} finally {setBusy(false)}}}>{t('save.retry')}</button>}
    {warn&&<button className="btn ghost sm" onClick={()=>manage({kind:'save-recovery'})}>{t('save.recovery.title')}</button>}
    <button className="btn ghost sm" onClick={()=>manage({kind:'settings',tab:'save'})}>{t('settings.slots.title')}</button>
  </div>
}
