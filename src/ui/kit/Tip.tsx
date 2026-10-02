import { createPortal } from 'react-dom'
import { Children, Fragment, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { create } from 'zustand'
import { t } from '../../i18n'
import { Icon } from './Icon'
import { glossaryParts, type GlossaryEntry } from './glossary'
import { inTipRect, inTipTransit, type TipPoint, type TipRect } from './tipTransit'

interface TipWindow { id: number; owner: string; content: ReactNode; x: number; y: number; sticky: boolean }
interface TipState {
  active: TipWindow | null
  pinned: TipWindow[]
  show(content: ReactNode, x: number, y: number, sticky?: boolean, owner?: string): void
  hide(owner?: string): void
  pin(id: number, x: number, y: number): void
  close(id: number): void
  clear(): void
}
let nextId = 0
export const useTipStore = create<TipState>(set => ({
  active: null, pinned: [],
  show: (content, x, y, sticky = false, owner = 'help') => set(s => ({ active: content ? { id: s.active?.owner === owner ? s.active.id : ++nextId, owner, content, x: s.active?.owner === owner ? s.active.x : x, y: s.active?.owner === owner ? s.active.y : y, sticky } : null })),
  hide: owner => set(s => !owner || s.active?.owner === owner ? { active: null } : s),
  pin: (id, x, y) => set(s => s.active?.id === id ? { pinned: [...s.pinned, { ...s.active, x, y }], active: null } : s),
  close: id => set(s => ({ active: s.active?.id === id ? null : s.active, pinned: s.pinned.filter(w => w.id !== id) })),
  clear: () => set({ active: null, pinned: [] }),
}))

// Keep the bubble still and protect slow crossings from its trigger to its controls.
let dismissTimer: ReturnType<typeof setTimeout> | undefined
let stopTransit: (() => void) | undefined
function holdTip() { clearTimeout(dismissTimer); stopTransit?.(); stopTransit = undefined }
function leaveTip(owner: string, from?: TipPoint, source?: TipRect) {
  holdTip()
  const dismiss = () => { holdTip(); useTipStore.getState().hide(owner) }
  const arm = (delay: number) => { clearTimeout(dismissTimer); dismissTimer = setTimeout(dismiss, delay) }
  if (from && source) {
    let safe = true
    const track = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      if (useTipStore.getState().active?.owner !== owner) { holdTip(); return }
      const bubble = document.querySelector(`[data-tip-owner="${CSS.escape(owner)}"]`)
      if (!bubble) { dismiss(); return }
      const point = { x: event.clientX, y: event.clientY }
      const nextSafe = inTipRect(point, source) || inTipTransit(point, from, bubble.getBoundingClientRect())
      if (nextSafe) clearTimeout(dismissTimer)
      else if (safe) arm(300)
      safe = nextSafe
    }
    document.addEventListener('pointermove', track)
    stopTransit = () => document.removeEventListener('pointermove', track)
  }
  arm(600)
}

/** Plain text of a tooltip title, also used as the accessible name of icon controls. */
function labelOf(node: ReactNode): string | undefined {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) { for (const n of node) { const l = labelOf(n); if (l) return l } return undefined }
  if (isValidElement(node)) {
    const p = node.props as { title?: ReactNode; children?: ReactNode }
    return labelOf(p.title) ?? labelOf(p.children)
  }
  return undefined
}

const touchReg: { stamp: number; list: { el: Element; resolve: () => ReactNode }[] } = { stamp: -1, list: [] }
const showAt = (el: Element, content: ReactNode, owner = 'help') => {
  holdTip()
  const r = el.getBoundingClientRect()
  useTipStore.getState().show(content, r.left + Math.min(r.width / 2, 24) - 14, r.bottom - 10, true, owner)
}
export function showTouchTip(target: Element): boolean {
  const hit = touchReg.list.find(x => x.el.contains(target))
  if (!hit) return false
  const c = hit.resolve()
  if (!c) return false
  showAt(hit.el, c)
  return true
}

/** Wrap a single element; each trigger can only dismiss its own transient window. */
export function Tip({ content, children, delay = 180, label }: { content: ReactNode | (() => ReactNode); children: ReactElement; delay?: number; label?: string }) {
  const owner = useId()
  const timer = useRef<number | undefined>(undefined)
  const inside = useRef(false)
  useEffect(() => () => { window.clearTimeout(timer.current); useTipStore.getState().hide(owner) }, [owner])
  if (!isValidElement(children)) return children
  const resolve = () => (typeof content === 'function' ? (content as () => ReactNode)() : content)
  const props = children.props as Record<string, unknown>
  const name = label ?? (typeof content === 'function' ? undefined : labelOf(content))
  return cloneElement(children as ReactElement<Record<string, unknown>>, {
    ...(name && props['aria-label'] === undefined ? { 'aria-label': name } : {}),
    onPointerEnter: (e: React.PointerEvent) => {
      ;(props.onPointerEnter as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') return
      inside.current = true; holdTip()
      const { clientX, clientY } = e
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { if (inside.current) useTipStore.getState().show(resolve(), clientX, clientY, false, owner) }, delay)
    },
    onPointerLeave: (e: React.PointerEvent) => {
      ;(props.onPointerLeave as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') return
      inside.current = false; window.clearTimeout(timer.current); leaveTip(owner, { x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect())
    },
    onPointerDown: (e: React.PointerEvent) => {
      ;(props.onPointerDown as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') {
        if (touchReg.stamp !== e.timeStamp) { touchReg.stamp = e.timeStamp; touchReg.list = [] }
        touchReg.list.push({ el: e.currentTarget as Element, resolve })
      }
      window.clearTimeout(timer.current); useTipStore.getState().hide(owner)
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      ;(props.onFocus as ((e: React.FocusEvent) => void) | undefined)?.(e)
      if (!e.currentTarget.matches(':focus-visible')) return
      const r = e.currentTarget.getBoundingClientRect()
      holdTip(); useTipStore.getState().show(resolve(), r.right - 6, r.bottom - 6, false, owner)
    },
    onBlur: (e: React.FocusEvent) => {
      ;(props.onBlur as ((e: React.FocusEvent) => void) | undefined)?.(e)
      leaveTip(owner)
    },
  })
}

function Term({ entry, children }: { entry: GlossaryEntry; children: string }) {
  const owner = useId()
  const body = <TipBody title={entry.name} body={<GlossaryText exclude={[entry.id]}>{entry.body}</GlossaryText>} />
  const open = (el: HTMLElement) => showAt(el, body, owner)
  return <Tip content={body} label={entry.name}>
    <span className="glossary-term" role="button" tabIndex={0} aria-label={t('glossary.explain', { term: entry.name })}
      onClick={e => { e.stopPropagation(); open(e.currentTarget) }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); open(e.currentTarget) } }}>{children}</span>
  </Tip>
}

const PLAIN_TAGS = new Set(['button', 'a', 'input', 'textarea', 'select', 'option', 'svg', 'code', 'pre'])
/** Enrich prose only. Attribute strings, user inputs, SVG, and action labels retain their original values. */
export function GlossaryText({ children, exclude = [] }: { children: ReactNode; exclude?: readonly string[] }): ReactNode {
  return Children.map(children, child => {
    if (typeof child === 'string') return glossaryParts(child, exclude).map((p, i) => p.entry ? <Term key={i} entry={p.entry}>{p.text}</Term> : p.text)
    if (!isValidElement(child) || (typeof child.type === 'string' && PLAIN_TAGS.has(child.type))) return child
    // Custom components handle their own children; do not inject controls into unknown interactive surfaces.
    if (typeof child.type !== 'string' && child.type !== Fragment) return child
    const props = child.props as { children?: ReactNode; role?: string; contentEditable?: boolean }
    if (props.role === 'button' || props.contentEditable || !props.children) return child
    return cloneElement(child as ReactElement<{ children?: ReactNode }>, {}, <GlossaryText exclude={exclude}>{props.children}</GlossaryText>)
  })
}

function TipWindowView({ window: w, pinned, order }: { window: TipWindow; pinned: boolean; order: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: w.x + (pinned ? 0 : 14), top: w.y + (pinned ? 0 : 18) })
  const [viewport, setViewport] = useState(0)
  useEffect(() => {
    const resize = () => setViewport(n => n + 1)
    globalThis.addEventListener('resize', resize)
    return () => globalThis.removeEventListener('resize', resize)
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const width = el.offsetWidth, height = el.offsetHeight
    let left = w.x + (pinned ? 0 : 14), top = w.y + (pinned ? 0 : 18)
    if (!pinned && left + width > globalThis.innerWidth - 8) left = w.x - width - 12
    if (!pinned && top + height > globalThis.innerHeight - 8) top = w.y - height - 12
    setPos({ left: Math.max(8, Math.min(left, globalThis.innerWidth - width - 8)), top: Math.max(8, Math.min(top, globalThis.innerHeight - height - 8)) })
  }, [w.x, w.y, w.content, pinned, viewport])
  return <div className={`tip${pinned ? ' tip-pinned' : ''}`} data-tip-owner={w.owner} ref={ref} style={{ ...pos, zIndex: 1000 + order }} role={pinned ? 'dialog' : 'tooltip'} aria-label={labelOf(w.content) ?? t('glossary.window')}
    onPointerEnter={holdTip} onPointerLeave={e => { if (!pinned && !w.sticky) leaveTip(w.owner, { x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect()) }}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); useTipStore.getState().close(w.id) } }}>
    <div className="tip-actions">
      {pinned ? <span className="tip-pin-label">{t('glossary.pinned')}</span> : <button type="button" className="btn ghost sm tip-pin" aria-label={t('glossary.pin')} title={t('glossary.pin')} onClick={() => { holdTip(); useTipStore.getState().pin(w.id, pos.left, pos.top) }}><Icon name="pin" size={14} />{t('glossary.pin.short')}</button>}
      <button type="button" className="btn ghost sm" aria-label={t('glossary.close')} onClick={() => useTipStore.getState().close(w.id)}><Icon name="close" size={14} /></button>
    </div>
    <div className="tip-content">{w.content}</div>
  </div>
}

export function TipLayer() {
  const { active, pinned } = useTipStore()
  useEffect(() => () => holdTip(), [active?.id])
  useEffect(() => {
    if (!active?.sticky) return
    let armed = false
    const arm = globalThis.setTimeout(() => { armed = true }, 0)
    const off = (e: PointerEvent) => {
      if (armed && !(e.target instanceof Element && e.target.closest('.tip, .glossary-term, .help'))) useTipStore.getState().hide(active.owner)
    }
    document.addEventListener('pointerdown', off, true)
    return () => { globalThis.clearTimeout(arm); document.removeEventListener('pointerdown', off, true) }
  }, [active?.id, active?.sticky, active?.owner])
  if (!active && !pinned.length) return null
  return createPortal(<>{pinned.map((w, i) => <TipWindowView key={w.id} window={w} pinned order={i} />)}{active && <TipWindowView key={active.id} window={active} pinned={false} order={pinned.length} />}</>, document.body)
}

/** The '?' help icon: click or touch also opens a persistent explanation. */
export function Help({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const owner = useId()
  const body = <>{title && <div className="tip-title">{title}</div>}<GlossaryText>{children}</GlossaryText></>
  return <Tip content={body} delay={60}>
    <span className="help" role="button" tabIndex={0} aria-label={labelOf(title) ? `${labelOf(title)} · ?` : '?'}
      onClick={e => { e.stopPropagation(); showAt(e.currentTarget, body, owner) }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); showAt(e.currentTarget, body, owner) } }}>?</span>
  </Tip>
}

export function TipBody({ title, body, flavor, extra }: { title: ReactNode; body?: ReactNode; flavor?: ReactNode; extra?: ReactNode }) {
  return <><div className="tip-title">{title}</div>{body && <div><GlossaryText>{body}</GlossaryText></div>}<GlossaryText>{extra}</GlossaryText>{flavor && <div className="tip-flavor">{flavor}</div>}</>
}
