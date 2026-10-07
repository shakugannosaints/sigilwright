import { useMemo, useState } from 'react'
import { APP_VERSION } from '../about'
import { fmtDuration, t, useLocale } from '../../i18n'
import { activeSaveSlot, canCreateActiveSave, canPlaySave, enterPreparedGame, switchSaveSlotPersisted, deleteSaveSlotPersisted, game, hasSave, saveSlotName, saveStatus } from '../runtime'
import { useSaveSlotsChange, useUI } from '../store'
import { startMusic, playTrack } from '../audio/music'
import { audioContext, sfx } from '../audio/sfx'
import { Icon } from '../kit/Icon'

import { ReleaseNotes } from './ReleaseNotes'
import { SpeedrunBadge } from '../shell/Speedrun'

const TAU = Math.PI * 2
const S = 200

function polyPts(n: number, r: number, rot: number) {
  return Array.from({ length: n }, (_, i) => { const a = rot + (i * TAU) / n; return [S + r * Math.cos(a), S + r * Math.sin(a)] as const })
}
const pathOf = (pts: readonly (readonly [number, number])[]) => 'M' + pts.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join('L') + 'Z'

/** The emblem: hexagram double ring, drawn stroke by stroke. */
function Emblem() {
  const parts = useMemo(() => {
    const R = 150
    return [
      { d: `M${S - R},${S}a${R},${R} 0 1,0 ${2 * R},0a${R},${R} 0 1,0 ${-2 * R},0`, len: TAU * R, cls: 'em-ward' },
      { d: pathOf(polyPts(3, R, -Math.PI / 2)), len: 3 * R * Math.sqrt(3), cls: 'em-line' },
      { d: pathOf(polyPts(3, R, Math.PI / 2)), len: 3 * R * Math.sqrt(3), cls: 'em-line' },
      { d: `M${S - R / 2},${S}a${R / 2},${R / 2} 0 1,0 ${R},0a${R / 2},${R / 2} 0 1,0 ${-R},0`, len: TAU * R / 2, cls: 'em-line' },
      { d: pathOf(polyPts(6, R / 2, -Math.PI / 2)), len: 6 * R / 2, cls: 'em-fine' },
    ]
  }, [])
  const ticks = useMemo(() => Array.from({ length: 72 }, (_, i) => {
    const a = (i * TAU) / 72
    const r1 = 168, r2 = i % 6 === 0 ? 178 : 173
    return `M${(S + r1 * Math.cos(a)).toFixed(1)},${(S + r1 * Math.sin(a)).toFixed(1)}L${(S + r2 * Math.cos(a)).toFixed(1)},${(S + r2 * Math.sin(a)).toFixed(1)}`
  }).join(''), [])
  const verts = polyPts(6, 150, -Math.PI / 2)
  return (
    <svg className="emblem" viewBox="0 0 400 400">
      <g className="em-bezel"><circle cx={S} cy={S} r={186} className="em-fine" /><path d={ticks} className="em-tick" /></g>
      {parts.map((p, i) => (
        <path key={i} d={p.d} className={`em-draw ${p.cls}`} style={{ strokeDasharray: p.len, strokeDashoffset: p.len, animationDelay: `${0.25 + i * 0.45}s` }} />
      ))}
      {verts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.2} className="em-node" style={{ animationDelay: `${2.4 + i * 0.08}s` }} />)}
      <circle cx={S} cy={S} r={2.6} className="em-node" style={{ animationDelay: '2.9s' }} />
    </svg>
  )
}

export function Title() {
  useLocale()
  useSaveSlotsChange()
  const setView = useUI(s => s.setView)
  const resumeStudio = useUI(s => s.resumeStudio)
  const setModal = useUI(s => s.setModal)
  const [speedrun, setSpeedrun] = useState(false)
  const [entering,setEntering]=useState(false)
  const phase=saveStatus().phase
  const waiting=phase==='loading'||phase==='preparing'
  const fresh = canCreateActiveSave()
  const saved = !fresh && hasSave() && (game.state.designOrder.length > 0 || !!game.state.studioDraft?.doc.shapes.length || game.state.life.playTime > 5)
  const enter = async () => {
    if(entering||!canPlaySave())return
    setEntering(true)
    try {
    if (fresh) {
      const result = await switchSaveSlotPersisted(activeSaveSlot(), speedrun ? 'speedrun' : 'normal')
      if (!result.ok) { useUI.getState().toast({ tone: 'plain', titleKey: `settings.slots.${result.reason}` }); return }
    }
    if(!await enterPreparedGame())return
    audioContext()
    startMusic()
    playTrack('workshop')
    sfx('open')
    if (saved && !(game.state.studioDraft && game.state.designOrder.length === 0)) setView('blueprint')
    else resumeStudio()
    } finally {setEntering(false)}
  }
  return (
    <div className="view title-screen">
      <div className="ts-top">
        <button className="btn ghost ts-settings" onClick={() => setModal({ kind: 'settings' })}><Icon name="settings" size={16} />{t('settings.title')}</button>
      </div>
      <div className="ts-layout">
      <div className="ts-center">
        <Emblem />
        <div className="ts-word">
          <div className="ts-eyebrow latin">Sigilwright</div>
          <h1 className="ts-name serif">{t('game.title')}</h1>
          <div className="ts-tag serif">{t('flavor.title.tagline')}</div>
        </div>
        <div className="ts-actions">
          {fresh && <label className="ts-speedrun"><input type="checkbox" checked={speedrun} onChange={e => setSpeedrun(e.target.checked)} />{t('speedrun.create')}</label>}
          <button className="btn primary ts-go" autoFocus disabled={entering||!canPlaySave()} onClick={enter}>
            {t(waiting ? `save.status.${phase}` : entering ? 'save.status.preparing' : saved ? 'title.continue' : 'title.start')}
            <Icon name="chevronRight" size={14} />
          </button>
          {saved && <span className="ts-meta mono">{t('title.playTime', { t: fmtDuration(game.state.life.playTime * 1000) })}</span>}
          <SpeedrunBadge />
          <span className="ts-save-label">{t('title.currentSave', { name: saveSlotName() || t('settings.slots.default', { n: activeSaveSlot() }) })}</span>
          {!canPlaySave() && !waiting && <span className="ts-save-label warn">{t('settings.slots.unreadable')}</span>}
        </div>
      </div>
      <ReleaseNotes />
      </div>
      <div className="ts-foot">
        <span className="mono faint">{APP_VERSION} · {t('title.build')}</span>
        <span className="spacer" />
        {saved && (
          <button className="btn ghost sm" onClick={() => setModal({ kind: 'confirm', titleKey: 'settings.reset', bodyKey: 'settings.reset.body', confirmKey: 'settings.reset.do', danger: true, onConfirm: async () => {
            if (!await deleteSaveSlotPersisted(activeSaveSlot())) useUI.getState().toast({ tone: 'plain', titleKey: 'settings.slots.storage' })
          } })}>
            <Icon name="trash" size={14} />{t('settings.reset')}
          </button>
        )}
      </div>
    </div>
  )
}
