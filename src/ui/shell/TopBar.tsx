import { ELEMENTS } from '../../core/sigil/types'
import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import { fmt, fmtRate } from '../../core/math/format'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI, type View } from '../store'
import { Icon } from '../kit/Icon'
import { Tip, TipBody } from '../kit/Tip'
import { sfx } from '../audio/sfx'

export function ResGlyph({ id, size = 18 }: { id: string; size?: number }) {
  const def = R.resources.get(id)
  return (
    <span className="res-glyph" style={{ width: size, height: size, fontSize: size * 0.6, color: def?.color, borderColor: def?.color }}>
      {def?.glyph}
    </span>
  )
}

function ResItem({ id, big }: { id: string; big?: boolean }) {
  const nf = useUI(s => s.settings.numberFormat)
  const amount = game.state.res[id] ?? new Decimal(0)
  const rate = game.rate(id)
  return (
    <Tip content={() => <TipBody title={t(`res.${id}`)} body={t(`res.${id}.desc`)} extra={rate > 0 ? <div className="mono" style={{ marginTop: 6, color: 'var(--text-0)' }}>{fmtRate(rate, nf)}</div> : undefined} />}>
      <div className={`res-item ${big ? 'big' : ''}`} data-res={id}>
        <ResGlyph id={id} size={big ? 22 : 16} />
        <div className="res-nums">
          <span className="res-amt mono">{fmt(amount, nf)}</span>
          {rate > 0 && <span className="res-rate mono">+{fmt(rate, nf, true)}/s</span>}
        </div>
      </div>
    </Tip>
  )
}

const NAV: { view: View; icon: string; key: string; visible: () => boolean }[] = [
  { view: 'blueprint', icon: 'blueprint', key: 'nav.blueprint', visible: () => true },
  { view: 'studio', icon: 'studio', key: 'nav.studio', visible: () => true },
  { view: 'ley', icon: 'ley', key: 'nav.ley', visible: () => game.leyOpen() },
  { view: 'album', icon: 'album', key: 'nav.album', visible: () => game.state.ward >= 6 },
  { view: 'codex', icon: 'codex', key: 'nav.codex', visible: () => !!game.state.flags.altar || game.state.life.reforges > 0 },
  { view: 'stars', icon: 'stars', key: 'nav.stars', visible: () => game.state.life.reforges > 0 || game.state.run.manaTotal.gte(1e5) },
]

export function TopBar() {
  useTicker(6)
  useGameChange()
  const view = useUI(s => s.view)
  const setView = useUI(s => s.setView)
  const openStudio = useUI(s => s.openStudio)
  const setModal = useUI(s => s.setModal)
  const nf = useUI(s => s.settings.numberFormat)
  const s = game.state
  const shown = ELEMENTS.filter(e => s.res[e]?.gt(0) || game.rate(e) > 0)
  const canReforge = game.canReforge()
  const codexNew = view !== 'codex' && game.codexNews().length > 0
  return (
    <header className="topbar">
      <div className="tb-brand">
        <span className="tb-mark"><Icon name="sigil" size={20} /></span>
        <span className="tb-name serif">{t('game.title')}</span>
      </div>
      <nav className="tb-nav">
        {NAV.filter(n => n.visible()).map(n => (
          <button key={n.view} data-guide={`nav-${n.view}`} className={`tb-tab ${view === n.view ? 'on' : ''}`}
            onClick={() => { sfx('tap'); n.view === 'studio' ? openStudio(useUI.getState().studioDesign) : setView(n.view) }}>
            <Icon name={n.icon} size={16} />
            <span>{t(n.key)}</span>
            {n.view === 'codex' && codexNew && <i className="tb-dot" />}
          </button>
        ))}
      </nav>
      <div className="tb-res">
        <ResItem id="mana" big />
        {shown.map(e => <ResItem key={e} id={e} />)}
        {(s.res.insight.gt(0) || game.rate('insight') > 0) && <ResItem id="insight" />}
        {(s.res.stardust.gt(0) || s.life.reforges > 0) && <ResItem id="stardust" />}
        {(s.res.crown?.gt(0) || s.life.ascensions > 0) && <ResItem id="crown" />}
        {(s.res.seal?.gt(0) || s.life.unities > 0) && <ResItem id="seal" />}
      </div>
      <div className="tb-right">
        {canReforge && (
          <Tip content={<TipBody title={t('reforge.ready')} body={t('reforge.ready.desc', { n: fmt(game.reforgeGain(), nf) })} />}>
            <button data-guide="reforge" className={`btn primary sm tb-reforge ${view === 'stars' ? 'on' : ''}`} onClick={() => { sfx('tap'); setView('stars') }}>
              <Icon name="reforge" size={14} /> {t('reforge.name')} <span className="mono">+{fmt(game.reforgeGain(), nf)}</span>
            </button>
          </Tip>
        )}
        <Tip content={t('settings.title')}>
          <button className="btn ghost icon" onClick={() => { sfx('tap'); setModal({ kind: 'settings' }) }}><Icon name="settings" /></button>
        </Tip>
      </div>
    </header>
  )
}
