import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI, type View } from '../store'
import { Icon } from '../kit/Icon'
import { Tip, TipBody } from '../kit/Tip'
import { sfx } from '../audio/sfx'
import { useDevice } from '../kit/device'
import { SpeedrunBadge } from './Speedrun'
import { requestReforge } from './reforge'
import { useShellDisplay } from './ShellDisplay'
import { SearchButton } from '../kit/PageSearch'
import { LanguagePicker } from './LanguagePicker'
import { useEffect, useRef } from 'react'
import { SaveStatusButton } from './SaveStatus'
import { desktop } from '../desktop'

export function ResGlyph({ id, size = 18 }: { id: string; size?: number }) {
  const def = R.resources.get(id)
  const color = def && `var(--resource-${id}, ${def.color})`
  return (
    <span className="res-glyph" style={{ width: size, height: size, fontSize: size * (def?.glyph&&def.glyph.length>1?.85/def.glyph.length:.6), color, borderColor: color }}>
      {def?.glyph}
    </span>
  )
}

const NAV: { view: View; icon: string; key: string; visible: () => boolean }[] = [
  { view: 'blueprint', icon: 'blueprint', key: 'nav.blueprint', visible: () => true },
  { view: 'studio', icon: 'studio', key: 'nav.studio', visible: () => true },
  { view: 'ley', icon: 'ley', key: 'nav.ley', visible: () => game.leyOpen() },
  { view: 'album', icon: 'album', key: 'nav.album', visible: () => game.state.ward >= 6 },
  { view: 'codex', icon: 'codex', key: 'nav.codex', visible: () => !!game.state.flags.altar || game.state.life.reforges > 0 },
  { view: 'stars', icon: 'stars', key: 'nav.stars', visible: () => game.state.life.reforges > 0 || game.state.run.manaTotal.gte(1e5) },
  { view: 'library', icon: 'codex', key: 'nav.library', visible: () => true },
]

/** View tabs: in the top bar on desktop, in the bottom bar on phones. */
function NavTabs({ bottom = false }: { bottom?: boolean }) {
  const locale = useLocale()
  const host = useRef<HTMLElement>(null)
  const view = useUI(s => s.view)
  const setView = useUI(s => s.setView)
  const resumeStudio = useUI(s => s.resumeStudio)
  const codexNew = view !== 'codex' && game.codexNews().length > 0
  useEffect(() => {
    if (bottom) host.current?.querySelector('.tb-tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [bottom, view, locale])
  return (
    <nav ref={host} className={bottom ? 'm-nav' : 'tb-nav'}>
      {NAV.filter(n => n.visible()).map(n => (
        <Tip key={n.view} content={t(n.key)} delay={360}>
          <button data-guide={`nav-${n.view}`} className={`tb-tab ${view === n.view ? 'on' : ''}`} aria-current={view === n.view ? 'page' : undefined}
            onClick={() => { sfx('tap'); n.view === 'studio' ? resumeStudio() : setView(n.view) }}>
            <Icon name={n.icon} size={bottom ? 19 : 16} />
            <span className="tb-tab-label">{t(bottom ? `${n.key}.short` : n.key)}</span>
            {n.view === 'codex' && codexNew && <i className="tb-dot" />}
          </button>
        </Tip>
      ))}
    </nav>
  )
}

/** Phone layout: the view tabs live in a bar along the bottom edge. */
export function BottomNav() {
  useTicker(2)
  useGameChange()
  return <NavTabs bottom />
}

export function TopBar() {
  useLocale()
  useTicker(6)
  useGameChange()
  const setView = useUI(s => s.setView)
  const setModal = useUI(s => s.setModal)
  const mobile = useDevice(d => d.mobile)
  const nf = useUI(s => s.settings.numberFormat)
  const curves = useShellDisplay()
  const reforge = curves.display?.reforge
  const canReforge = reforge?.can ?? false, reforgePastPeak = reforge?.pastPeak ?? false
  return (
    <header className="topbar">
      <div className="tb-brand">
        <span className="tb-mark"><Icon name="sigil" size={20} /></span>
        <span className="tb-name serif">{t('game.title')}</span>
      </div>
      {!mobile && <NavTabs />}
      <SaveStatusButton />
      <div className="tb-right">
        <SearchButton />
        {desktop?.steam && <Tip label={t('weekly.title')} target={{ id: 'weekly', section: 'requirements' }} content={t('wiki.weekly.intro')}><button className="btn ghost icon" aria-label={t('weekly.title')} onClick={() => setModal({kind:'weekly'})}><Icon name="trial" /></button></Tip>}
        <SpeedrunBadge />
        {canReforge && (
          <Tip content={<TipBody title={t('reforge.ready')} target={{ id: 'stardust', section: 'calculation' }} body={t('reforge.ready.desc', { n: fmt(reforge!.gain, nf) })} />}>
            <button data-guide="reforge" disabled={curves.pending} aria-busy={curves.pending} className={`btn primary sm tb-reforge ${reforgePastPeak ? 'past-peak' : 'rising'}`} aria-label={`${t('reforge.name')} · ${t(reforgePastPeak ? 'reforge.state.past' : 'reforge.state.rising')}`} onClick={e => { sfx('tap'); if (e.shiftKey) { if (!curves.pending) requestReforge() } else setView('stars') }} onContextMenu={e => { e.preventDefault(); if (!curves.pending) requestReforge() }}>
              <Icon name="reforge" size={14} />{!mobile && <> {t('reforge.name')}</>} <span className="mono">+{fmt(reforge!.gain, nf)}</span>
            </button>
          </Tip>
        )}
        <LanguagePicker />
        <Tip content={t('settings.title')}>
          <button className="btn ghost icon" aria-label={t('settings.title')} onClick={() => { sfx('tap'); setModal({ kind: 'settings' }) }}><Icon name="settings" /></button>
        </Tip>
      </div>
    </header>
  )
}
