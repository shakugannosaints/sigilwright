import { GlossaryText } from '../kit/Tip'
import { useState } from 'react'
import { t } from '../../i18n'
import { fmtDuration } from '../../core/math/format'
import type { SaveSlotInfo } from '../../core/save/slots'
import { activeSaveSlot, canCreateActiveSave, canPlaySave, createSaveSlot, deleteSaveSlot, game, renameSaveSlot, saveIsBusy, saveSlotInfos, switchSaveSlot } from '../runtime'
import { speedrunTime } from '../../core/economy/speedrun'
import { useSaveSlotsChange, useUI } from '../store'
import { Icon } from '../kit/Icon'
import './saveSlots.css'
import './speedrun.css'

function SlotCard({ info }: { info: SaveSlotInfo }) {
  const [name, setName] = useState(info.name)
  const [message, setMessage] = useState('')
  const [speedrun, setSpeedrun] = useState(false)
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
    <div className="save-slot-head"><strong>{title}</strong><span className="save-slot-badge">{t(active ? 'settings.slots.current' : info.exists ? 'settings.slots.ready' : 'settings.slots.empty')}</span></div>
    <div className="save-slot-name">
      <input className="field" value={name} maxLength={24} placeholder={label} aria-label={t('settings.slots.name', { n: info.id })} onChange={e => { setName(e.target.value); setMessage('') }} />
      <button className="btn ghost sm" disabled={name.trim() === info.name} onClick={() => {
        setMessage(renameSaveSlot(info.id, name) ? 'settings.slots.renamed' : 'settings.slots.storage')
      }}>{t('settings.slots.rename')}</button>
    </div>
    <p className={`save-slot-summary ${info.damaged ? 'warn' : 'dim'}`}><GlossaryText>{info.damaged ? t('settings.slots.unreadable') : info.exists ? t('settings.slots.summary', { ward: progress.ward, n: progress.designs, time: fmtDuration(progress.playTime * 1000) }) : t('settings.slots.new')}</GlossaryText></p>
    {run && <p className="save-slot-speedrun mono"><GlossaryText>{t('speedrun.name')} · {speedrunTime(run.time)} · {t('speedrun.steps', { n: run.steps })}</GlossaryText></p>}
    {fresh && !info.damaged && <label className="save-slot-mode"><input type="checkbox" checked={speedrun} onChange={e => setSpeedrun(e.target.checked)} />{t('speedrun.create')}</label>}
    {info.exists && info.lastSeen > 0 && <p className="save-slot-date faint"><GlossaryText>{t('settings.slots.last', { time: new Date(info.lastSeen).toLocaleString('zh-CN') })}</GlossaryText></p>}
    <div className="save-slot-actions">
      <button className={`btn sm ${active && !fresh ? 'ghost' : 'primary'}`} disabled={saveIsBusy() || (active && !fresh) || info.damaged} onClick={() => {
        const result = fresh ? createSaveSlot(info.id, speedrun ? 'speedrun' : 'normal') : switchSaveSlot(info.id)
        if (!result.ok) setMessage(`settings.slots.${result.reason}`)
      }}><Icon name={fresh ? 'plus' : 'save'} size={14} />{t(fresh ? 'settings.slots.create' : active ? 'settings.slots.current' : 'settings.slots.switch')}</button>
      {info.exists && <button className="btn ghost sm save-slot-delete" disabled={saveIsBusy()} onClick={() => manage({
        kind: 'confirm', titleKey: 'settings.slots.delete', bodyKey: 'settings.slots.delete.body', params: { name: title },
        confirmKey: 'settings.slots.delete', danger: true, onConfirm: () => {
          const ok = deleteSaveSlot(info.id)
          if (!ok) toast({ tone: 'plain', titleKey: 'settings.slots.storage' })
          else if (!active) manage({ kind: 'save-slots' })
        },
      })}><Icon name="trash" size={14} />{t('settings.slots.delete')}</button>}
    </div>
    <p className="save-slot-status" role="status"><GlossaryText>{message && t(message)}</GlossaryText></p>
  </section>
}

/** Shared by the title screen and the settings save tab. */
export function SaveSlotsPanel() {
  useSaveSlotsChange()
  return <div className="save-slots">
    <p className="save-slots-help dim"><GlossaryText>{t('settings.slots.help')}</GlossaryText></p>
    {saveSlotInfos().map(info => <SlotCard key={info.id} info={info} />)}
  </div>
}
