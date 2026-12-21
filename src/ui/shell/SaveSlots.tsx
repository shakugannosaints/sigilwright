import { GlossaryText, Help } from '../kit/Tip'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fmtDuration, t, useLocale } from '../../i18n'

import type { SaveSlotInfo } from '../../core/save/slots'
import { activeSaveSlot, canCreateActiveSave, canPlaySave, deleteSaveSlotPersisted, exportSlotSavePersisted, game, readCompatibilitySource, renameSaveSlot, replaceSaveSlotPersisted, saveIsBusy, saveSlotInfos, switchSaveSlotPersisted } from '../runtime'
import { Game } from '../../core/economy/game'
import { readSaveCodeInBackground, SAVE_FILE_ACCEPT, readTextFile } from '../saveLoader'
import { downloadText } from '../kit/download'
import { readRetiredBackups, downloadRetiredBackup } from '../../core/save/retiredBackup'
import { downloadRawSave, SaveStatusDetails } from './SaveStatus'
import { speedrunTime } from '../../core/economy/speedrun'
import { useSaveSlotsChange, useUI } from '../store'
import { Icon } from '../kit/Icon'
import './saveSlots.css'
import './speedrun.css'
import { SaveHeritagePanel } from './SaveCompatibility'

function SlotCard({ info }: { info: SaveSlotInfo }) {
  const locale = useLocale()
  const [name, setName] = useState(info.name)
  const [message, setMessage] = useState('')
  const [speedrun, setSpeedrun] = useState(false)
  const [backingUp,setBackingUp]=useState(false)
  const [reading,setReading]=useState(false)
  const fileInput=useRef<HTMLInputElement>(null),mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const active = info.id === activeSaveSlot()
  const fresh = !info.exists || (active && canCreateActiveSave())
  const run = active && game.state.speedrun ? { time: game.state.speedrun.finishedAt ?? game.state.speedrun.elapsed, steps: game.state.speedrun.steps.length } : info.speedrun
  const label = t('settings.slots.default', { n: info.id })
  const title = info.name || label
  const progress = active && canPlaySave() ? {
    ward: game.state.ward, designs: game.state.designOrder.length, playTime: game.state.life.playTime,
  } : info
  const manage = useUI(s => s.setModal)
  const toast = useUI(s => s.toast)
  return <section className={`save-slot ${active ? 'active' : ''}`} role="group" aria-label={label}>
    <div className="save-slot-head"><strong>{title}</strong><span className="save-slot-badge">{t(info.loading?'save.status.loading':info.deferred?'save.status.deferred':info.unavailable?'save.unavailable':active ? 'settings.slots.current' : info.exists ? 'settings.slots.ready' : 'settings.slots.empty')}</span></div>
    <div className="save-slot-name">
      <input className="field" value={name} maxLength={24} placeholder={label} aria-label={t('settings.slots.name', { n: info.id })} onChange={e => { setName(e.target.value); setMessage('') }} />
      <button className="btn ghost sm" disabled={name.trim() === info.name} onClick={() => {
        setMessage(renameSaveSlot(info.id, name) ? 'settings.slots.renamed' : 'settings.slots.storage')
      }}>{t('settings.slots.rename')}</button>
    </div>
    <p className={`save-slot-summary ${info.damaged ? 'warn' : 'dim'}`}><GlossaryText>{info.loading?t('save.status.loading'):info.deferred&&!info.lastSeen?t('save.status.deferred'):info.unavailable?t('save.unavailable.help'):info.damaged ? t('settings.slots.unreadable') : info.exists ? t('settings.slots.summary', { ward: progress.ward, n: progress.designs, time: fmtDuration(progress.playTime * 1000) }) : t('settings.slots.new')}</GlossaryText></p>
    {info.damaged&&!info.unavailable&&<p className="save-slot-summary warn">{t('save.damaged.help')}</p>}
    {info.damage&&<details className="save-slot-cause"><summary>{t('save.damaged.cause')}</summary><code>{info.damage}</code></details>}
    {run && <p className="save-slot-speedrun mono"><GlossaryText>{t('speedrun.name')} · {speedrunTime(run.time)} · {t('speedrun.steps', { n: run.steps })}</GlossaryText></p>}
    {fresh && !info.damaged && <label className="save-slot-mode"><input type="checkbox" checked={speedrun} onChange={e => setSpeedrun(e.target.checked)} />{t('speedrun.create')}</label>}
    {info.exists && info.lastSeen > 0 && <p className="save-slot-date faint"><GlossaryText>{t('settings.slots.last', { time: new Date(info.lastSeen).toLocaleString(locale) })}</GlossaryText></p>}
    <div className="save-slot-actions">
      {info.exists&&!info.unavailable&&<button className="btn ghost sm" disabled={reading||saveIsBusy()} onClick={async()=>{
        setReading(true)
        try {const raw=await readCompatibilitySource(info.id);if(mounted.current)manage({kind:'save-compatibility',raw,sourceSlot:info.id})}
        catch{if(mounted.current)setMessage('save.restore.invalid')}
        finally{if(mounted.current)setReading(false)}
      }}>{t('save.compatibility.open')}</button>}
      <button className={`btn sm ${active && !fresh ? 'ghost' : 'primary'}`} disabled={saveIsBusy() || (active && !fresh) || info.damaged} onClick={async () => {
        const result = await switchSaveSlotPersisted(info.id, fresh ? speedrun ? 'speedrun' : 'normal' : undefined)
        if (!result.ok) setMessage(`settings.slots.${result.reason}`)
      }}><Icon name={fresh ? 'plus' : 'save'} size={14} />{t(fresh ? 'settings.slots.create' : active ? 'settings.slots.current' : 'settings.slots.switch')}</button>
      {info.exists&&!info.damaged&&<button className="btn ghost sm" disabled={saveIsBusy()} onClick={async()=>{
        try {downloadText(await exportSlotSavePersisted(info.id),`sigilwright-save-${info.id}-${Date.now()}.txt`)} catch {setMessage('settings.slots.storage')}
      }}><Icon name="export" size={14}/>{t('settings.export.file')}</button>}
      {info.damaged&&<button className="btn ghost sm" disabled={backingUp} onClick={async()=>{
        setBackingUp(true)
        try {setMessage(await downloadRawSave(info.id)?'save.backup.done':'save.backup.partial')} catch {setMessage('settings.slots.storage')}
        finally {setBackingUp(false)}
      }}><Icon name="export" size={14}/>{t('save.backup.raw')}</button>}
      {info.damaged&&<><input ref={fileInput} type="file" accept={SAVE_FILE_ACCEPT} hidden aria-label={t('save.restore.file')} onChange={async event=>{
        const file=event.target.files?.[0];event.target.value=''
        if(!file)return
        setReading(true)
        try {
          const text=await readTextFile(file)
          if(!mounted.current)return
          const next=new Game(await readSaveCodeInBackground(text.trim()))
          if(!mounted.current)return
          manage({kind:'confirm',titleKey:'settings.import.confirm',bodyKey:'settings.import.confirm.body',params:{name:title},confirmKey:'settings.import.do',onConfirm:async()=>{
            const ok=await replaceSaveSlotPersisted(info.id,next)
            toast({tone:ok?'gold':'plain',titleKey:ok?'settings.import.done':'settings.slots.storage'})
            if(ok&&!active)manage({kind:'settings',tab:'save'})
          }})
        } catch {if(mounted.current){try{const text=await readTextFile(file);manage({kind:'save-compatibility',raw:text,sourceSlot:info.id})}catch{setMessage('save.restore.invalid')}}}
        finally {if(mounted.current)setReading(false)}
      }}/><button className="btn ghost sm" disabled={reading||saveIsBusy()} onClick={()=>fileInput.current?.click()}><Icon name="import" size={14}/>{t('save.restore.file')}</button></>}
      {info.exists && <button className="btn ghost sm save-slot-delete" disabled={saveIsBusy()} onClick={() => manage({
        kind: 'confirm', titleKey: 'settings.slots.delete', bodyKey: 'settings.slots.delete.body', params: { name: title },
        confirmKey: 'settings.slots.delete', danger: true, onConfirm: async () => {
          const ok = await deleteSaveSlotPersisted(info.id)
          if (!ok) toast({ tone: 'plain', titleKey: 'settings.slots.storage' })
          else if (!active) manage({ kind: 'settings', tab: 'save' })
        },
      })}><Icon name="trash" size={14} />{t('settings.slots.delete')}</button>}
    </div>
    <p className="save-slot-status" role="status"><GlossaryText>{message && t(message)}</GlossaryText></p>
  </section>
}

export function SaveSlotsPanel({ transfers }: { transfers?: ReactNode }) {
  useLocale()
  useSaveSlotsChange()
  const [backup,setBackup]=useState(false)
  const [selected,setSelected]=useState(activeSaveSlot)
  const infos=saveSlotInfos()
  const current=infos.find(info=>info.id===selected)!
  useEffect(()=>{let mounted=true;void readRetiredBackups().then(rows=>{if(mounted)setBackup(rows.length>0)}).catch(()=>{});return()=>{mounted=false}},[])
  return <div className="save-slots">
    <SaveStatusDetails/>
    <SaveHeritagePanel/>
    {backup&&<button className="btn ghost sm" onClick={()=>void downloadRetiredBackup().catch(()=>useUI.getState().toast({tone:'plain',titleKey:'settings.slots.storage'}))}>{t('settings.slots.retiredBackup')}</button>}
    <div className="save-slots-help an-eyebrow-row">{t('settings.slots.title')}<Help title={t('settings.slots.title')} article="saves" section="slots">{t('settings.slots.help')}</Help></div>
    <div className="save-slot-picker" role="group" aria-label={t('settings.slots.title')}>
      {infos.map(info => <button key={info.id} className="btn ghost" aria-pressed={selected===info.id} onClick={()=>setSelected(info.id)}>
        <strong>{info.name || t('settings.slots.default',{n:info.id})}</strong>
        <small>{t(info.loading?'save.status.loading':info.damaged?'settings.slots.unreadable':info.id===activeSaveSlot()?'settings.slots.current':info.exists?'settings.slots.ready':'settings.slots.empty')}</small>
      </button>)}
    </div>
    <SlotCard key={current.id} info={current} />
    {current.id===activeSaveSlot() && transfers}
  </div>
}
