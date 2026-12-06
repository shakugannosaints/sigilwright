import { createPortal } from 'react-dom'
import { Children, Fragment, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { create } from 'zustand'
import { t, useLocale } from '../../i18n'
import { Icon } from './Icon'
import { useReadingZoom } from './readingZoom'
import { GLOSSARY, glossaryParts, glossaryTermForLabel, type GlossaryEntry } from './glossary'
import { definitionTargetForTerm, explanationSummary, openWiki, type WikiDetail, type WikiTarget } from '../codex/wikiReference'
import { WIKI_ENTRIES } from '../codex/wikiCatalog'
import { inTipRect, inTipTransit, type TipPoint, type TipRect } from './tipTransit'
import { glossaryAvailable } from './contentVisibility'
import { game } from '../runtime'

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
export function Tip({ content, children, delay = 320, label, target }: { content: ReactNode | (() => ReactNode); children: ReactElement; delay?: number; label?: string; target?: WikiTarget }) {
  const owner = useId()
  const timer = useRef<number | undefined>(undefined)
  const inside = useRef(false)
  const anchor = useRef<TipPoint | undefined>(undefined)
  useEffect(() => () => { window.clearTimeout(timer.current); useTipStore.getState().hide(owner) }, [owner])
  if (!content || !isValidElement(children)) return children
  const resolve = () => {
    const resolved = typeof content === 'function' ? (content as () => ReactNode)() : content
    if (typeof resolved !== 'string') return resolved
    if (!target) {
      const term = termForTitle(resolved)
      if (term) return <TermTipBody id={term.id} />
    }
    return target || resolved.length > 120 || resolved.includes('\n')
      ? <TipBody title={label ?? t('wiki.ui.context')} body={resolved} target={target} /> : resolved
  }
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
  if (!glossaryAvailable(game, entry)) return children
  const target = definitionTargetForTerm(entry.id)
  const body = <TermTipBody id={entry.id} />
  const open = () => { useTipStore.getState().clear(); openWiki(target) }
  return <Tip content={body} label={entry.name}>
    <span className="glossary-term" role="button" tabIndex={0} aria-label={t('glossary.explain', { term: entry.name })} data-glossary-term={entry.id} data-wiki-article={target.id} data-wiki-section={target.section} data-wiki-term={target.term}
      onClick={e => { e.stopPropagation(); const selection = window.getSelection(); if (e.currentTarget.closest('[data-selectable-text]') && selection && !selection.isCollapsed) return; open() }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); open() } }}>{children}</span>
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
  const reading = useReadingZoom('dialog')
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
  }, [w.x, w.y, w.content, pinned, viewport, reading.style])
  return <div className={`tip${pinned ? ' tip-pinned' : ''}`} data-tip-owner={w.owner} data-tip-id={w.id} ref={ref} data-reading-zoom="dialog" style={{ ...reading.style, ...pos, zIndex: 1000 + order }} role={pinned ? 'dialog' : 'tooltip'} aria-label={labelOf(w.content) ?? t('glossary.window')}
    onPointerEnter={holdTip} onPointerLeave={e => { if (!pinned) leaveTip(w.owner, { x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect()) }}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); useTipStore.getState().close(w.id) } }}>
    <div className="tip-actions">
      {pinned ? <span className="tip-pin-label">{t('glossary.pinned')}</span> : <Tip content={t('glossary.pin')}><button type="button" className="btn ghost sm tip-pin" aria-label={t('glossary.pin')} onClick={() => { holdTip(); useTipStore.getState().pin(w.id, pos.left, pos.top) }}><Icon name="pin" size={14} />{t('glossary.pin.short')}</button></Tip>}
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

/** The '?' shows a summary on hover and opens the full reference on activation. */
export function Help({ title, children, article, section, term: termId }: { title?: ReactNode; children: ReactNode; article?: string; section?: string; term?: string }) {
  const term = article ? undefined : termForTitle(title)
  const target = article
    ? WIKI_ENTRIES.some(entry => entry.id === article) ? { id: article, section, term: termId } : { id: 'context' }
    : term ? definitionTargetForTerm(term.id) : { id: 'context' }
  const detail = { title: title ?? t('wiki.ui.context'), content: <GlossaryText>{children}</GlossaryText> }
  const open = () => { useTipStore.getState().clear(); openWiki(target, detail) }
  const body = <TipBody title={detail.title} body={children} target={target} detail={detail} />
  return <Tip content={body}>
    <span className="help" role="button" tabIndex={0} aria-label={labelOf(title) ? `${labelOf(title)} · ?` : '?'} data-wiki-article={target.id} data-wiki-section={target.section} data-wiki-term={target.term}
      onClick={e => { e.preventDefault(); e.stopPropagation(); open() }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); open() } }}>?</span>
  </Tip>
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}
function termForTitle(title: ReactNode): GlossaryEntry | undefined {
  if (typeof title !== 'string') return undefined
  const term = glossaryTermForLabel(title)
  return term && glossaryAvailable(game, term) ? term : undefined
}
export function TipBody({ title, body, extra, facts = extra, target, detail, exclude = [] }: { title: ReactNode; body?: ReactNode; extra?: ReactNode; facts?: ReactNode; target?: WikiTarget; detail?: WikiDetail; exclude?: readonly string[] }) {
  useLocale()
  const term = target ? undefined : termForTitle(title)
  const destination = target ?? (term ? definitionTargetForTerm(term.id) : { id: 'context' })
  const full = detail ?? { title, content: <>{body && <div><GlossaryText>{body}</GlossaryText></div>}<GlossaryText>{extra}</GlossaryText></> }
  const summary = explanationSummary(textOf(body))
  const open = () => { useTipStore.getState().clear(); openWiki(destination, full) }
  return <><div className="tip-title"><button className="tip-reference-title" onClick={e => { e.stopPropagation(); open() }}>{title}</button></div>
    {summary && <div className="tip-summary"><GlossaryText exclude={destination.term ? [...exclude, destination.term] : exclude}>{summary}</GlossaryText></div>}
    <div className="tip-facts">{facts}</div>
    <button className="tip-reference-link" data-wiki-article={destination.id} data-wiki-section={destination.section} data-wiki-term={destination.term} onClick={e => { e.stopPropagation(); open() }}>{t('wiki.ui.read')} <Icon name="chevronRight" size={12} /></button></>
}

export function TermTipBody({ id, facts }: { id: string; facts?: ReactNode }) {
  useLocale()
  const entry = GLOSSARY.find(term => term.id === id)!
  return <TipBody title={entry.name} body={entry.body} target={definitionTargetForTerm(id)} exclude={[id]} facts={facts} />
}
