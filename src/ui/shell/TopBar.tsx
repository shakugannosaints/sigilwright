import { useDismiss } from '../kit/useDismiss'
import { useEffect, useRef, useState } from 'react'
import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import { fmt, fmtRate } from '../../core/math/format'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI, type View } from '../store'
import { Icon } from '../kit/Icon'
import { Tip, TipBody } from '../kit/Tip'
import { sfx } from '../audio/sfx'
import { useDevice } from '../kit/device'
import { SpeedrunBadge } from './Speedrun'
import { requestReforge } from './reforge'
import { calculationText } from '../kit/calculations'
import { defaultResourceOrder, resourceOrder } from './resourceOrder'
import { useCurveScores } from '../stars/useCurveScores'
import { usePrestigeDisplay } from '../stars/usePrestigeDisplay'

export function ResGlyph({ id, size = 18 }: { id: string; size?: number }) {
  const def = id === 'infinityInk' ? { color: '#e8c47a', glyph: '墨' } : R.resources.get(id)
  return (
    <span className="res-glyph" style={{ width: size, height: size, fontSize: size * 0.6, color: def?.color, borderColor: def?.color }}>
      {def?.glyph}
    </span>
  )
}

/** Approximate rendered width of a resource item (mono digits), used to fit the strip. */
function resWidth(id: string, big: boolean, nf: ReturnType<typeof useUI.getState>['settings']['numberFormat']): number {
  const amt = fmt(game.state.res[id] ?? 0, nf).length
  const r = game.rate(id)
  const rate = r.gt(0) ? fmt(r, nf, true).length + 3 : 0
  return (big ? 22 : 16) + 7 + Math.max(amt * (big ? 9.8 : 8), rate * 6.2) + 4
}

function ResItem({ id, big }: { id: string; big?: boolean }) {
  const nf = useUI(s => s.settings.numberFormat)
  const amount = game.state.res[id] ?? new Decimal(0)
  const rate = game.rate(id)
  const [bump, setBump] = useState(0)
  useEffect(() => {
    let tm = 0
    const on = (e: Event) => {
      if (!(e as CustomEvent<string[]>).detail?.includes(id)) return
      setBump(k => Math.abs(k) + 1)
      window.clearTimeout(tm)
      tm = window.setTimeout(() => setBump(k => -Math.abs(k)), 900)
    }
    window.addEventListener('sw:bump', on)
    return () => { window.removeEventListener('sw:bump', on); window.clearTimeout(tm) }
  }, [id])
  return (
    <Tip content={() => <TipBody title={t(`res.${id}`)} body={t(`res.${id}.desc`)} extra={<>{calculationText(id) && <p className="calculation-text">{calculationText(id)}</p>}{rate.gt(0) && <div className="mono" style={{ marginTop: 6, color: 'var(--text-0)' }}>{fmtRate(rate, nf)}</div>}</>} />}>
      <div className={`res-item ${big ? 'big' : ''}`} data-res={id}>
        <ResGlyph id={id} size={big ? 22 : 16} />
        <div className="res-nums">
          <span key={Math.abs(bump)} className={`res-amt mono ${bump > 0 ? 'bump' : ''}`}>{fmt(amount, nf)}</span>
          {rate.gt(0) && <span className="res-rate mono">+{fmt(rate, nf, true)}/s</span>}
        </div>
      </div>
    </Tip>
  )
}

const NAV: { view: View; icon: string; key: string; visible: () => boolean }[] = [
  { view: 'blueprint', icon: 'blueprint', key: 'nav.blueprint', visible: () => true },
  { view: 'studio', icon: 'studio', key: 'nav.studio', visible: () => true },
  { view: 'infinity', icon: 'sigil', key: 'nav.infinity', visible: () => !!game.state.infinity?.unlocked && !game.state.infinity.n0RitePending },
  { view: 'ley', icon: 'ley', key: 'nav.ley', visible: () => game.leyOpen() },
  { view: 'album', icon: 'album', key: 'nav.album', visible: () => game.state.ward >= 6 },
  { view: 'codex', icon: 'codex', key: 'nav.codex', visible: () => !!game.state.flags.altar || game.state.life.reforges > 0 },
  { view: 'stars', icon: 'stars', key: 'nav.stars', visible: () => game.state.life.reforges > 0 || game.state.run.manaTotal.gte(1e5) },
]

/** View tabs: in the top bar on desktop, in the bottom bar on phones. */
function NavTabs({ bottom = false }: { bottom?: boolean }) {
  const view = useUI(s => s.view)
  const setView = useUI(s => s.setView)
  const resumeStudio = useUI(s => s.resumeStudio)
  const codexNew = view !== 'codex' && game.codexNews().length > 0
  return (
    <nav className={bottom ? 'm-nav' : 'tb-nav'}>
      {NAV.filter(n => n.visible()).map(n => (
        <Tip key={n.view} content={t(n.key)} delay={360}>
          <button data-guide={`nav-${n.view}`} className={`tb-tab ${view === n.view ? 'on' : ''}`}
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
  useTicker(6)
  useGameChange()
  const setView = useUI(s => s.setView)
  const setModal = useUI(s => s.setModal)
  const mobile = useDevice(d => d.mobile)
  const nf = useUI(s => s.settings.numberFormat)
  const savedOrder = useUI(s => s.settings.resourceOrder)
  const order = resourceOrder(defaultResourceOrder(game), savedOrder)
  const resRef = useRef<HTMLDivElement>(null)
  const [resW, setResW] = useState(2000)
  const [more, setMore] = useState(false)
  const moreDis = useDismiss(more, () => setMore(false))
  useEffect(() => {
    const el = resRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setResW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const GAP = mobile ? 12 : 18, MORE = 46
  let used = 0
  let fit = 0
  for (let i = 0; i < order.length; i++) {
    const w = resWidth(order[i], i === 0, nf) + (i ? GAP : 0)
    const reserve = i < order.length - 1 ? MORE + GAP : 0
    if (i > 0 && used + w + reserve > resW) break
    used += w
    fit = i + 1
  }
  const visible = order.slice(0, fit)
  const hidden = order.slice(fit)
  const curves = useCurveScores(game)
  const reforge = usePrestigeDisplay(game, curves.pending, () => ({
    can: game.canReforge(), gain: game.reforgeGain(),
    pastPeak: game.reforgePeak().gt(0) && game.reforgeRate().lt(game.reforgePeak().mul(0.95)),
  }))
  const canReforge = reforge?.can ?? false, reforgePastPeak = reforge?.pastPeak ?? false
  return (
    <header className="topbar">
      <div className="tb-brand">
        <span className="tb-mark"><Icon name="sigil" size={20} /></span>
        <span className="tb-name serif">{t('game.title')}</span>
      </div>
      {!mobile && <NavTabs />}
      <div className="tb-res" ref={resRef} data-guide="stored-elements">
        {visible.map((id, i) => <ResItem key={id} id={id} big={i === 0} />)}
        {hidden.length > 0 && (
          <div className="tb-more-wrap" {...moreDis}>
            <Tip content={t('topbar.more', { n: hidden.length })}>
              <button className={`btn ghost sm tb-more mono ${more ? 'on' : ''}`} aria-expanded={more} onClick={() => { setMore(!more); sfx('tap') }}>+{hidden.length}</button>
            </Tip>
            {more && (
              <div className="tb-more-pop panel">
                {hidden.map(id => <ResItem key={id} id={id} />)}
                <button className="btn ghost sm" onClick={() => { setMore(false); setModal({ kind: 'settings' }) }}>{t('settings.resourceOrder')}</button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="tb-right">
        <SpeedrunBadge />
        {canReforge && (
          <Tip content={<TipBody title={t('reforge.ready')} body={t('reforge.ready.desc', { n: fmt(reforge!.gain, nf) })} />}>
            <button data-guide="reforge" disabled={curves.pending} aria-busy={curves.pending} className={`btn primary sm tb-reforge ${reforgePastPeak ? 'past-peak' : 'rising'}`} aria-label={`${t('reforge.name')} · ${t(reforgePastPeak ? 'reforge.state.past' : 'reforge.state.rising')}`} onClick={e => { sfx('tap'); if (e.shiftKey) { if (!curves.pending) requestReforge() } else setView('stars') }} onContextMenu={e => { e.preventDefault(); if (!curves.pending) requestReforge() }}>
              <Icon name="reforge" size={14} />{!mobile && <> {t('reforge.name')}</>} <span className="mono">+{fmt(reforge!.gain, nf)}</span>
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
