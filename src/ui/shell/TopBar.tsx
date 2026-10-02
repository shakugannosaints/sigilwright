import { useDismiss } from '../kit/useDismiss'
import { useEffect, useRef, useState } from 'react'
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
import { useDevice } from '../kit/device'
import { SpeedrunBadge } from './Speedrun'
import { requestReforge } from './reforge'
import { BrandMark } from '../art/BrandMark'
import { SystemEmblem, type SystemEmblemName } from '../art/Emblem'

export function ResGlyph({ id, size = 18 }: { id: string; size?: number }) {
  const def = R.resources.get(id)
  const color = `var(--${id}, ${def?.color ?? 'currentColor'})`
  return (
    <span className="res-glyph" style={{ width: size, height: size, fontSize: size * 0.6, color, borderColor: color }}>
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
    <Tip content={() => <TipBody title={t(`res.${id}`)} body={t(`res.${id}.desc`)} extra={rate.gt(0) ? <div className="mono" style={{ marginTop: 6, color: 'var(--text-0)' }}>{fmtRate(rate, nf)}</div> : undefined} />}>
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
        <Tip key={n.view} content={<div className="system-tip"><SystemEmblem name={n.view as SystemEmblemName} /><span>{t(n.key)}</span></div>} delay={360}>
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
  const view = useUI(s => s.view)
  const setView = useUI(s => s.setView)
  const setModal = useUI(s => s.setModal)
  const mobile = useDevice(d => d.mobile)
  const nf = useUI(s => s.settings.numberFormat)
  const s = game.state
  // Resource strip, in priority order: mana, the newest prestige currency, insight, elements by rate.
  const prestige = ([['seal', s.res.seal?.gt(0) || s.life.unities > 0], ['crown', s.res.crown?.gt(0) || s.life.ascensions > 0], ['stardust', s.res.stardust.gt(0) || s.life.reforges > 0]] as [string, boolean][]).filter(x => x[1]).map(x => x[0])
  const elems = ELEMENTS.filter(e => s.res[e]?.gt(0) || game.rate(e).gt(0)).sort((a, b) => game.rate(b).cmp(game.rate(a)))
  const insight = s.res.insight.gt(0) || game.rate('insight').gt(0) ? ['insight'] : []
  const order = ['mana', ...prestige.slice(0, 1), ...insight, ...elems, ...prestige.slice(1)]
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
  const canReforge = game.canReforge()
  return (
    <header className="topbar">
      <div className="tb-brand">
        <span className="tb-mark"><BrandMark size={20} /></span>
        <span className="tb-name serif">{t('game.title')}</span>
      </div>
      {!mobile && <NavTabs />}
      <div className="tb-res" ref={resRef}>
        {visible.map((id, i) => <ResItem key={id} id={id} big={i === 0} />)}
        {hidden.length > 0 && (
          <div className="tb-more-wrap" {...moreDis}>
            <Tip content={t('topbar.more', { n: hidden.length })}>
              <button className={`btn ghost sm tb-more mono ${more ? 'on' : ''}`} aria-expanded={more} onClick={() => { setMore(!more); sfx('tap') }}>+{hidden.length}</button>
            </Tip>
            {more && (
              <div className="tb-more-pop panel">
                {hidden.map(id => <ResItem key={id} id={id} />)}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="tb-right">
        <SpeedrunBadge />
        {canReforge && (
          <Tip content={<TipBody title={t('reforge.ready')} body={t('reforge.ready.desc', { n: fmt(game.reforgeGain(), nf) })} />}>
            <button data-guide="reforge" className={`btn primary sm tb-reforge ${view === 'stars' ? 'on' : ''}`} onClick={e => { sfx('tap'); if (e.shiftKey) requestReforge(); else setView('stars') }} onContextMenu={e => { e.preventDefault(); requestReforge() }}>
              <Icon name="reforge" size={14} />{!mobile && <> {t('reforge.name')}</>} <span className="mono">+{fmt(game.reforgeGain(), nf)}</span>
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
