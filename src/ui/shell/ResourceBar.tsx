import { useEffect, useId, useRef, useState } from 'react'
import Decimal from 'break_eternity.js'
import { fmt, fmtRate } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Icon } from '../kit/Icon'
import { Tip, TipBody, useTipStore } from '../kit/Tip'
import { ResGlyph } from './TopBar'
import { defaultResourceOrder, moveResource, resourceOrder, saveResourceOrder } from './resourceOrder'
import './resourceBar.css'
import { useDevice } from '../kit/device'
import { useShellDisplay } from './ShellDisplay'

function ResourceValue({ id }: { id: string }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const { resourceRates } = useShellDisplay()
  const amount = game.state.res[id] ?? new Decimal(0), rate = resourceRates ? resourceRates[id] ?? new Decimal(0) : undefined
  const [bump, setBump] = useState(0)
  useEffect(() => {
    let timer = 0
    const on = (e: Event) => {
      if (!(e as CustomEvent<string[]>).detail?.includes(id)) return
      setBump(n => Math.abs(n) + 1)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setBump(n => -Math.abs(n)), 900)
    }
    window.addEventListener('sw:bump', on)
    return () => { window.removeEventListener('sw:bump', on); window.clearTimeout(timer) }
  }, [id])
  return <Tip content={() => <TipBody title={t(`res.${id}`)} body={t(`res.${id}.desc`)} target={{ id: 'term-index', term: id }} extra={<>
    {rate && !rate.eq(0) && <div className="mono">{fmtRate(rate, nf)}</div>}
  </>} />}>
    <div className="resource-value">
      <div className="resource-label"><ResGlyph id={id} size={16} /><span>{t(`res.${id}`)}</span></div>
      <div className="res-nums"><span key={Math.abs(bump)} className={`res-amt mono ${bump > 0 ? 'bump' : ''}`}>{fmt(amount, nf)}</span>
        <span className="res-rate mono">{rate ? `${rate.gte(0) ? '+' : ''}${fmt(rate, nf, true)}/s` : '…'}</span></div>
    </div>
  </Tip>
}

/** Folding and sorting change only display preferences, never resource production. */
export function ResourceBar() {
  useLocale()
  useTicker(6)
  useGameChange()
  const { resourceRates } = useShellDisplay()
  const saved = useUI(s => s.settings.resourceOrder)
  const savedCollapsed = useUI(s => s.settings.resourceBarCollapsed)
  const short = useDevice(d => d.mobile && d.short)
  const [expanded, setExpanded] = useState(false)
  const collapsed = short ? !expanded : savedCollapsed
  const listId = useId()
  const available = resourceOrder(defaultResourceOrder(game, resourceRates ?? {}), saved)
  const bar = useRef<HTMLElement>(null)
  const drag = useRef<{ id: string; pointer: number; order: string[]; x: number; y: number; moved: boolean } | null>(null)
  const [preview, setPreview] = useState<string[] | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const order = preview ?? available
  const write = (next: string[], id: string) => {
    const ui = useUI.getState()
    ui.setSettings({ resourceOrder: saveResourceOrder(next, ui.settings.resourceOrder) })
    setAnnouncement(t('resource.order.moved', { name: t(`res.${id}`), n: next.indexOf(id) + 1 }))
  }
  const finish = (cancel = false) => {
    const state = drag.current
    if (!state) return
    drag.current = null
    if (bar.current?.hasPointerCapture(state.pointer)) bar.current.releasePointerCapture(state.pointer)
    if (!cancel && state.moved) write(state.order, state.id)
    setPreview(null); setActive(null)
  }
  return <section ref={bar} className={`resource-bar ${active ? 'sorting' : ''}`} aria-label={t('resource.bar')} data-guide="stored-elements" data-collapsed={collapsed}
    onKeyDown={e => { if (e.key === 'Escape' && drag.current) { e.preventDefault(); e.stopPropagation(); finish(true) } }}
    onPointerMove={e => {
      const state = drag.current
      if (!state || state.pointer !== e.pointerId) return
      if (!state.moved && Math.hypot(e.clientX - state.x, e.clientY - state.y) < 5) return
      state.moved = true
      const list = bar.current!.querySelector<HTMLElement>('.resource-list')!
      if (list.scrollWidth > list.clientWidth) {
        const bounds = list.getBoundingClientRect()
        if (e.clientX < bounds.left + 32) list.scrollBy({ left: -24 })
        else if (e.clientX > bounds.right - 32) list.scrollBy({ left: 24 })
      }
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-resource]')
      if (!hit || !bar.current!.contains(hit) || hit.dataset.resource === state.id) return
      state.order = moveResource(state.order, state.id, state.order.indexOf(hit.dataset.resource!))
      setPreview(state.order)
    }} onPointerUp={() => finish()} onPointerCancel={() => finish(true)} onLostPointerCapture={() => finish(true)}>
    <ol id={listId} className="resource-list" hidden={collapsed}>
      {!collapsed && order.map(id => <li key={id} className={`resource-cell ${active === id ? 'dragging' : ''}`} data-resource={id} data-res={id}>
        <Tip content={t('resource.order.help')}>
          <button type="button" className="resource-grip" aria-label={t('resource.order.drag', { name: t(`res.${id}`) })} aria-pressed={active === id}
            onPointerDown={e => {
              if (e.button !== 0) return
              e.preventDefault(); e.stopPropagation()
              e.currentTarget.focus()
              useTipStore.getState().clear()
              drag.current = { id, pointer: e.pointerId, order: [...available], x: e.clientX, y: e.clientY, moved: false }
              setPreview([...available]); setActive(id)
              bar.current!.setPointerCapture(e.pointerId)
            }} onKeyDown={e => {
              const index = order.indexOf(id)
              const target = e.key === 'Home' ? 0 : e.key === 'End' ? order.length - 1
                : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? index + 1 : undefined
              if (target === undefined) return
              e.preventDefault(); e.stopPropagation()
              write(moveResource(order, id, target), id)
            }}><Icon name="grip" size={12} /></button>
        </Tip>
        <ResourceValue id={id} />
      </li>)}
    </ol>
    {!collapsed && <Tip content={t('settings.resourceOrder.reset')}><button type="button" className="resource-reset btn ghost icon sm" disabled={!Array.isArray(saved) || !saved.length}
      aria-label={t('settings.resourceOrder.reset')} onClick={() => useUI.getState().setSettings({ resourceOrder: [] })}><Icon name="undo" size={14} /></button></Tip>}
    <Tip content={t(collapsed ? 'resource.bar.expand' : 'resource.bar.collapse')}>
      <button type="button" className="resource-toggle" aria-expanded={!collapsed} aria-controls={listId}
        aria-label={t(collapsed ? 'resource.bar.expand' : 'resource.bar.collapse')}
        onKeyDown={e => e.stopPropagation()} onClick={() => {
          finish(true)
          useTipStore.getState().clear()
          if(short)setExpanded(collapsed)
          else useUI.getState().setSettings({ resourceBarCollapsed: !collapsed })
        }}>
        <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={14} />
        {collapsed && <span>{t('resource.bar')}</span>}
      </button>
    </Tip>
    <span className="sr-only" role="status">{announcement}</span>
  </section>
}
