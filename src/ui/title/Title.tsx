import { useState } from 'react'
import { BrandMark } from '../art/BrandMark'
import { APP_VERSION } from '../about'
import { t } from '../../i18n'
import { activeSaveSlot, canCreateActiveSave, canPlaySave, createSaveSlot, game, hasSave, saveSlotName, wipeSave } from '../runtime'
import { useSaveSlotsChange, useUI } from '../store'
import { startMusic, playTrack } from '../audio/music'
import { audioContext, sfx } from '../audio/sfx'
import { Icon } from '../kit/Icon'
import { fmtDuration } from '../../core/math/format'
import { ReleaseNotes } from './ReleaseNotes'
import { SpeedrunBadge } from '../shell/Speedrun'

export function Title() {
  useSaveSlotsChange()
  const setView = useUI(s => s.setView)
  const resumeStudio = useUI(s => s.resumeStudio)
  const setModal = useUI(s => s.setModal)
  const [speedrun, setSpeedrun] = useState(false)
  const fresh = canCreateActiveSave()
  const saved = !fresh && hasSave() && (game.state.designOrder.length > 0 || !!game.state.studioDraft?.doc.shapes.length || game.state.life.playTime > 5)
  const enter = () => {
    if (fresh) {
      const result = createSaveSlot(activeSaveSlot(), speedrun ? 'speedrun' : 'normal')
      if (!result.ok) { useUI.getState().toast({ tone: 'plain', titleKey: `settings.slots.${result.reason}` }); return }
    }
    audioContext()
    startMusic()
    playTrack('workshop')
    sfx('open')
    if (saved && !(game.state.studioDraft && game.state.designOrder.length === 0)) setView('blueprint')
    else resumeStudio()
  }
  return (
    <div className="view title-screen">
      <div className="ts-top">
        <button className="btn ghost ts-settings" onClick={() => setModal({ kind: 'settings' })}><Icon name="settings" size={16} />{t('settings.title')}</button>
      </div>
      <div className="ts-layout">
      <div className="ts-center">
        <BrandMark />
        <div className="ts-word">
          <div className="ts-eyebrow latin">Sigilwright</div>
          <h1 className="ts-name serif">{t('game.title')}</h1>
          <div className="ts-tag serif">{t('flavor.title.tagline')}</div>
        </div>
        <div className="ts-actions">
          {fresh && <label className="ts-speedrun"><input type="checkbox" checked={speedrun} onChange={e => setSpeedrun(e.target.checked)} />{t('speedrun.create')}</label>}
          <button className="btn primary ts-go" autoFocus disabled={!canPlaySave()} onClick={enter}>
            {t(saved ? 'title.continue' : 'title.start')}
            <Icon name="chevronRight" size={14} />
          </button>
          {saved && <span className="ts-meta mono">{t('title.playTime', { t: fmtDuration(game.state.life.playTime * 1000) })}</span>}
          <SpeedrunBadge />
          <span className="ts-save-label">{t('title.currentSave', { name: saveSlotName() || t('settings.slots.default', { n: activeSaveSlot() }) })}</span>
          {!canPlaySave() && <span className="ts-save-label warn">{t('settings.slots.unreadable')}</span>}
        </div>
      </div>
      <ReleaseNotes />
      </div>
      <div className="ts-foot">
        <span className="mono faint">{APP_VERSION} · {t('title.build')}</span>
        <span className="spacer" />
        {saved && (
          <button className="btn ghost sm" onClick={() => setModal({ kind: 'confirm', titleKey: 'settings.reset', bodyKey: 'settings.reset.body', confirmKey: 'settings.reset.do', danger: true, onConfirm: () => {
            if (!wipeSave()) useUI.getState().toast({ tone: 'plain', titleKey: 'settings.slots.storage' })
          } })}>
            <Icon name="trash" size={14} />{t('settings.reset')}
          </button>
        )}
      </div>
    </div>
  )
}
