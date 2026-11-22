import { useRef, useState, useSyncExternalStore, useEffect } from 'react'
import { t, useLocale } from '../../i18n'
import { pack } from '../../core/save/save'
import { APP_VERSION, COMMUNITY_QQ } from '../about'
import { activeSaveSlot, migrationBackupToDownload, onSaveStatusChanged, rawSaveBackup, readCompatibilitySource, retrySave, retrySaveAfterExternalBackup, saveStatus, stopForSiteDataClear } from '../runtime'
import { clearSiteData, SiteDataClearError } from '../clearSiteData'
import { downloadText } from '../kit/download'
import { useUI } from '../store'
import { desktop } from '../desktop'

/** Recovery instructions remain available even when every browser storage write fails. */
export function SaveRecoveryPanel({onClose,onClearing}:{onClose:()=>void;onClearing?:(clearing:boolean)=>void}) {
  useLocale()
  const status=useSyncExternalStore(onSaveStatusChanged,saveStatus),raw=migrationBackupToDownload()
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[text,setText]=useState('')
  const [downloaded,setDownloaded]=useState<string>(),[confirmed,setConfirmed]=useState(false)
  const mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const attempt=async(run:()=>Promise<boolean>)=>{
    setBusy(true);setMessage('')
    try {if(await run()){if(mounted.current)onClose()}else if(mounted.current)setMessage('save.recovery.failed')}
    catch {if(mounted.current)setMessage('save.recovery.failed')}
    finally {if(mounted.current)setBusy(false)}
  }
  return <div className="save-recovery" data-selectable-text>
    <p>{t('save.recovery.intro')}</p>
    <ol>
      <li>{t('save.recovery.storage')}</li>
      <li>{t('save.recovery.keep')}</li>
      <li>{t('save.recovery.report',{group:COMMUNITY_QQ,version:APP_VERSION})}</li>
    </ol>
    {status.detail&&<details open className="save-health-cause"><summary>{t('save.damaged.cause')}</summary><code>{status.detail}</code></details>}
    <div className="save-recovery-actions">
      <button className="btn" disabled={busy} onClick={async()=>{
        setBusy(true)
        try {const slot=activeSaveSlot(),source=await readCompatibilitySource(slot);if(mounted.current)useUI.getState().setModal({kind:'save-compatibility',raw:source,sourceSlot:slot})}
        catch{if(mounted.current)setMessage('save.restore.invalid')}
        finally{if(mounted.current)setBusy(false)}
      }}>{t('save.compatibility.open')}</button>
      <button className="btn primary" disabled={busy} onClick={()=>void attempt(retrySave)}>{t('save.retry')}</button>
      <button className="btn ghost" disabled={busy} onClick={async()=>{
        setBusy(true);setMessage('')
        try {
          const backup=await rawSaveBackup(activeSaveSlot()),value=JSON.stringify(backup,null,2)
          if(!mounted.current)return
          setText(value)
          downloadText(value,`sigilwright-recovery-slot${backup.slot}-${Date.now()}.json`)
          setMessage((backup.database as {available:boolean}).available&&!Object.keys(backup.errors).length?'save.backup.done':'save.backup.partial')
        } catch {if(mounted.current)setMessage('save.recovery.downloadFailed')}
        finally {if(mounted.current)setBusy(false)}
      }}>{t('save.backup.raw')}</button>
      <button className="btn ghost" disabled={busy} onClick={()=>useUI.getState().setModal({kind:'settings',tab:'save'})}>{t('settings.slots.title')}</button>
    </div>
    {raw!==undefined&&<section className="save-recovery-manual">
      <p>{t('save.recovery.manual')}</p>
      <button className="btn ghost" disabled={busy} onClick={()=>{
        setConfirmed(false);setDownloaded(undefined)
        try {
          const code=raw.trim().startsWith('SW1.')?raw:pack('SW1.',raw)
          setText(code)
          downloadText(code,`sigilwright-before-migration-slot${activeSaveSlot()}-${Date.now()}.txt`)
          setDownloaded(raw);setMessage('save.recovery.locate')
        } catch {setMessage('save.recovery.downloadFailed')}
      }}>{t('save.recovery.downloadOld')}</button>
      <label className="save-recovery-check"><input type="checkbox" checked={confirmed} disabled={busy||downloaded!==raw} onChange={e=>setConfirmed(e.target.checked)}/>{t('save.recovery.confirmFile')}</label>
      <button className="btn primary" disabled={busy||downloaded!==raw||!confirmed} onClick={()=>void attempt(()=>retrySaveAfterExternalBackup(raw))}>{t('save.recovery.continue')}</button>
      <p className="dim">{t('save.recovery.saveWarning')}</p>
    </section>}
    {text&&<label className="save-recovery-copy">{t('save.recovery.copy')}<textarea className="field" aria-label={t('save.recovery.copy')} readOnly value={text} onFocus={e=>e.currentTarget.select()}/></label>}
    <section className="save-recovery-danger" aria-labelledby="save-clear-warning">
      <strong id="save-clear-warning">{t('save.recovery.clear.warning')}</strong>
      <p>{t(desktop ? 'desktop.resetHelp' : 'save.recovery.clear.help')}</p>
      <button className="btn danger" disabled={busy} onClick={async()=>{
        if(!window.confirm(t('save.recovery.clear.warning')+'\n'+t(desktop ? 'desktop.resetHelp' : 'save.recovery.clear.help')))return
        setBusy(true);onClearing?.(true);setMessage('save.recovery.clear.pending')
        try {stopForSiteDataClear();await clearSiteData(()=>{if(mounted.current)setMessage('save.recovery.clear.waiting')});window.location.reload()}
        catch(error){if(mounted.current){setMessage(error instanceof SiteDataClearError&&error.blocked?'save.recovery.clear.blocked':'save.recovery.clear.failed');setBusy(false);onClearing?.(false)}}
      }}>{t(desktop ? 'desktop.reset' : 'save.recovery.clear.action')}</button>
    </section>
    <p role="status">{message&&t(message)}</p>
  </div>
}
