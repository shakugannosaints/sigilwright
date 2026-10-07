import { createPortal } from 'react-dom'
import { Children, Fragment, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { create } from 'zustand'
import { t, useLocale } from '../../i18n'
import { Icon } from './Icon'
import { glossaryParts, type GlossaryEntry } from './glossary'
import { calculationText } from './calculations'
import { inTipRect, inTipTransit, type TipPoint, type TipRect } from './tipTransit'

interface TipWindow { id: number; owner: string; content: ReactNode; x: number; y: number; sticky: boolean; parentId?: number }
interface TipState {
  active: TipWindow | null
  ancestors: TipWindow[]
  pinned: TipWindow[]
  show(content: ReactNode, x: number, y: number, sticky?: boolean, owner?: string, parentId?: number): void
  returnTo(id: number): void
  hide(owner?: string): void
  pin(id: number, x: number, y: number): void
  close(id: number): void
  clear(): void
}
let nextId = 0
const chainOf = (s: TipState) => [...s.ancestors, ...(s.active ? [s.active] : [])]
const chainState = (chain: TipWindow[]) => ({ ancestors: chain.slice(0, -1), active: chain.at(-1) ?? null })
export const useTipStore = create<TipState>(set => ({
  active: null, ancestors: [], pinned: [],
  show: (content, x, y, sticky = false, owner = 'help', parentId) => set(s => {
    if (!content) return chainState([])
    const chain = chainOf(s), existing = chain.find(w => w.owner === owner)
    if (existing) return chainState(chain.map(w => w.id === existing.id ? { ...w, content, sticky } : w))
    const parent = chain.findIndex(w => w.id === parentId)
    // Stale events from an already closed portal cannot replace a newer explanation.
    if (parentId !== undefined && parent < 0 && !s.pinned.some(w => w.id === parentId)) return s
    return chainState([...chain.slice(0, parent + 1), { id: ++nextId, owner, content, x, y, sticky, parentId }])
  }),
  returnTo: id => set(s => {
    const chain = chainOf(s), index = chain.findIndex(w => w.id === id)
    return index >= 0 ? chainState(chain.slice(0, index + 1)) : s.pinned.some(w => w.id === id) ? chainState([]) : s
  }),
  hide: owner => set(s => {
    const chain = chainOf(s), index = chain.findIndex(w => w.owner === owner)
    return !owner ? chainState([]) : index >= 0 ? chainState(chain.slice(0, index)) : s
  }),
  pin: (id, x, y) => set(s => {
    const chain = chainOf(s), index = chain.findIndex(w => w.id === id)
    if (index < 0) return s
    return { ...chainState([]), pinned: [...s.pinned, { ...chain[index], x, y, parentId: undefined }] }
  }),
  close: id => set(s => {
    const chain = chainOf(s), index = chain.findIndex(w => w.id === id)
    return { ...chainState(index >= 0 ? chain.slice(0, index) : chain[0]?.parentId === id ? [] : chain), pinned: s.pinned.filter(w => w.id !== id) }
  }),
  clear: () => { holdTip(); transit = undefined; set({ active: null, ancestors: [], pinned: [] }) },
}))

// Keep the bubble still and protect slow crossings from its trigger to its controls.
let dismissTimer: ReturnType<typeof setTimeout> | undefined
let transit: { from: TipPoint; source: TipRect; targetIds: number[] } | undefined
function holdTip() { clearTimeout(dismissTimer); dismissTimer = undefined }
function armDismiss(delay = 240) {
  if (dismissTimer !== undefined) return
  dismissTimer = setTimeout(() => { holdTip(); transit = undefined; useTipStore.getState().hide() }, delay)
}
function leaveTip(owner: string, from?: TipPoint, source?: TipRect) {
  const s = useTipStore.getState(), own = chainOf(s).find(w => w.owner === owner)
  if (!own) return
  holdTip()
  if (from && source) {
    const chain = chainOf(s)
    transit = { from, source, targetIds: [...chain.map(w => w.id), ...(chain[0]?.parentId !== undefined ? [chain[0].parentId] : [])] }
  }
  armDismiss(600)
}

const parentOf = (el: Element) => {
  const id = el.closest<HTMLElement>('[data-tip-id]')?.dataset.tipId
  return id === undefined ? undefined : Number(id)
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
  useTipStore.getState().show(content, r.left + Math.min(r.width / 2, 24) - 14, r.bottom - 10, true, owner, parentOf(el))
}
export function showTouchTip(target: Element): boolean {
  const hit = touchReg.list.find(x => x.el.contains(target))
  if (!hit) return false
  const c = hit.resolve()
  if (!c) return false
  showAt(hit.el, c, hit.el.getAttribute('data-tip-trigger') ?? 'help')
  return true
}

/** Wrap a single element; each trigger can only dismiss its own transient window. */
export function Tip({ content, children, delay = 320, label }: { content: ReactNode | (() => ReactNode); children: ReactElement; delay?: number; label?: string }) {
  const owner = useId()
  const timer = useRef<number | undefined>(undefined)
  const inside = useRef(false)
  const anchor = useRef<TipPoint | undefined>(undefined)
  useEffect(() => () => { window.clearTimeout(timer.current); useTipStore.getState().hide(owner) }, [owner])
  if (!isValidElement(children)) return children
  const resolve = () => (typeof content === 'function' ? (content as () => ReactNode)() : content)
  const waitForHover = (e: React.PointerEvent) => {
    const { clientX, clientY } = e, parentId = parentOf(e.currentTarget)
    anchor.current = { x: clientX, y: clientY }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { if (inside.current) { holdTip(); useTipStore.getState().show(resolve(), clientX, clientY, false, owner, parentId) } }, delay)
  }
  const props = children.props as Record<string, unknown>
  const name = label ?? (typeof content === 'function' ? undefined : labelOf(content))
  return cloneElement(children as ReactElement<Record<string, unknown>>, {
    'data-tip-trigger': owner,
    ...(name && props['aria-label'] === undefined ? { 'aria-label': name } : {}),
    onPointerEnter: (e: React.PointerEvent) => {
      ;(props.onPointerEnter as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') return
      inside.current = true; holdTip()
      if (!chainOf(useTipStore.getState()).some(w => w.owner === owner)) waitForHover(e)
    },
    onPointerMove: (e: React.PointerEvent) => {
      ;(props.onPointerMove as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch' || !inside.current || chainOf(useTipStore.getState()).some(w => w.owner === owner)) return
      if (!anchor.current || Math.hypot(e.clientX - anchor.current.x, e.clientY - anchor.current.y) > 6) waitForHover(e)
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
      window.clearTimeout(timer.current)
      if (parentOf(e.currentTarget) === undefined) useTipStore.getState().hide(owner)
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      ;(props.onFocus as ((e: React.FocusEvent) => void) | undefined)?.(e)
      if (!e.currentTarget.matches(':focus-visible')) return
      const r = e.currentTarget.getBoundingClientRect()
      holdTip(); useTipStore.getState().show(resolve(), r.right - 6, r.bottom - 6, false, owner, parentOf(e.currentTarget))
    },
    onBlur: (e: React.FocusEvent) => {
      ;(props.onBlur as ((e: React.FocusEvent) => void) | undefined)?.(e)
      if (e.relatedTarget instanceof Element && e.relatedTarget.closest('.tip')) { holdTip(); return }
      leaveTip(owner)
    },
  })
}

function Term({ entry, children }: { entry: GlossaryEntry; children: string }) {
  useLocale()
  const owner = useId()
  const formula = calculationText(entry.id)
  const body = <TipBody title={entry.name} body={<GlossaryText exclude={[entry.id]}>{entry.body}</GlossaryText>} extra={formula && <p className="calculation-text"><GlossaryText exclude={[entry.id]}>{formula}</GlossaryText></p>} />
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
  useLocale()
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
  return <div className={`tip${pinned ? ' tip-pinned' : ''}`} data-tip-owner={w.owner} data-tip-id={w.id} ref={ref} style={{ ...pos, zIndex: 1000 + order }} role={pinned ? 'dialog' : 'tooltip'} aria-label={labelOf(w.content) ?? t('glossary.window')}
    onPointerEnter={holdTip} onPointerLeave={e => { if (!pinned) leaveTip(w.owner, { x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect()) }}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); useTipStore.getState().close(w.id) } }}>
    <div className="tip-actions">
      {pinned ? <span className="tip-pin-label">{t('glossary.pinned')}</span> : <button type="button" className="btn ghost sm tip-pin" aria-label={t('glossary.pin')} title={t('glossary.pin')} onClick={() => { holdTip(); useTipStore.getState().pin(w.id, pos.left, pos.top) }}><Icon name="pin" size={14} />{t('glossary.pin.short')}</button>}
      <button type="button" className="btn ghost sm" aria-label={t('glossary.close')} onClick={() => useTipStore.getState().close(w.id)}><Icon name="close" size={14} /></button>
    </div>
    <div className="tip-content">{w.content}</div>
  </div>
}

export function TipLayer() {
  const { active, ancestors, pinned } = useTipStore()
  useEffect(() => {
    let lastWindow: number | undefined
    const track = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const s = useTipStore.getState(), chain = chainOf(s)
      if (!s.active) { holdTip(); transit = undefined; lastWindow = undefined; return }
      const point = { x: e.clientX, y: e.clientY }
      const rootParent = chain[0]?.parentId
      const related = [...s.pinned.filter(w => w.id === rootParent), ...chain]
      const hit = [...related].reverse().find(w => {
        const el = document.querySelector(`[data-tip-id="${w.id}"]`)
        return el && inTipRect(point, el.getBoundingClientRect(), 0)
      })
      if (hit) {
        // Collapse only after the pointer actually visited a descendant window.
        const previousIndex = chain.findIndex(w => w.id === lastWindow)
        const index = chain.findIndex(w => w.id === hit.id)
        if (previousIndex >= 0 && index < previousIndex) s.returnTo(hit.id)
        lastWindow = hit.id
        holdTip(); transit = undefined
        return
      }
      const onTrigger = chain.some(w => {
        const el = document.querySelector(`[data-tip-trigger="${CSS.escape(w.owner)}"]`)
        return el && inTipRect(point, el.getBoundingClientRect(), 0)
      })
      const crossing = transit && (inTipRect(point, transit.source, 0) || transit.targetIds.some(id => {
        const target = document.querySelector(`[data-tip-id="${id}"]`)
        return target && inTipTransit(point, transit!.from, target.getBoundingClientRect())
      }))
      if (onTrigger || crossing) holdTip()
      else armDismiss()
    }
    const off = (e: PointerEvent) => {
      if (useTipStore.getState().active && !(e.target instanceof Element && e.target.closest('.tip, [data-tip-trigger], .glossary-term, .help'))) {
        holdTip(); transit = undefined; useTipStore.getState().hide()
      }
    }
    const blur = () => { holdTip(); transit = undefined; useTipStore.getState().hide() }
    document.addEventListener('pointermove', track)
    document.addEventListener('pointerover', track)
    document.addEventListener('pointerdown', off, true)
    globalThis.addEventListener('blur', blur)
    return () => { holdTip(); transit = undefined; document.removeEventListener('pointermove', track); document.removeEventListener('pointerover', track); document.removeEventListener('pointerdown', off, true); globalThis.removeEventListener('blur', blur) }
  }, [])
  useEffect(() => {
    if (!active) { holdTip(); transit = undefined }
  }, [active])
  if (!active && !pinned.length) return null
  return createPortal(<>{pinned.map((w, i) => <TipWindowView key={w.id} window={w} pinned order={i} />)}{[...ancestors, ...(active ? [active] : [])].map((w, i) => <TipWindowView key={w.id} window={w} pinned={false} order={pinned.length + i} />)}</>, document.body)
}

/** The '?' help icon: click or touch also opens a persistent explanation. */
export function Help({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const owner = useId()
  const body = <>{title && <div className="tip-title">{title}</div>}<GlossaryText>{children}</GlossaryText></>
  return <Tip content={body}>
    <span className="help" role="button" tabIndex={0} aria-label={labelOf(title) ? `${labelOf(title)} · ?` : '?'}
      onClick={e => { e.stopPropagation(); showAt(e.currentTarget, body, owner) }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); showAt(e.currentTarget, body, owner) } }}>?</span>
  </Tip>
}

export function TipBody({ title, body, flavor, extra }: { title: ReactNode; body?: ReactNode; flavor?: ReactNode; extra?: ReactNode }) {
  return <><div className="tip-title">{title}</div>{body && <div><GlossaryText>{body}</GlossaryText></div>}<GlossaryText>{extra}</GlossaryText>{flavor && <div className="tip-flavor">{flavor}</div>}</>
}
