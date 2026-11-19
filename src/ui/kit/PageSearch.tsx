import { Tip } from './Tip'
import { useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { t, useLocale } from '../../i18n'
import { useUI, type View } from '../store'
import { Icon } from './Icon'
import { openSheet } from './MobileSheet'
import './pageSearch.css'
import { useReadingZoom } from './readingZoom'

export interface SearchItem {
  id: string
  label: string
  detail?: string
  text?: string
  select(query?: string): void
}
export interface SearchSource {
  view: View
  scope: string
  title: string
  items: SearchItem[]
}

const useSearch = create<{ open: boolean; focus: number; source?: SearchSource }>(() => ({ open: false, focus: 0 }))
export const openPageSearch = () => useSearch.setState(s => ({ open: true, focus: s.focus + 1 }))

/** Sources contain presentation data and navigation only; searching never solves or buys. */
export function usePageSearchSource(source: SearchSource, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    useSearch.setState({ source })
    return () => { if (useSearch.getState().source === source) useSearch.setState({ source: undefined }) }
  }, [source, enabled])
}

const normal = (s: string) => s.normalize('NFKC').toLowerCase()
const indexText = new WeakMap<SearchItem, { label: string; text: string }>()
export function searchItems(items: SearchItem[], query: string): SearchItem[] {
  const words = normal(query).trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const direct: SearchItem[] = [], related: SearchItem[] = []
  for (const item of items) {
    let indexed = indexText.get(item)
    if (!indexed) { indexed = { label: normal(item.label), text: normal(`${item.label} ${item.detail ?? ''} ${item.text ?? ''}`) }; indexText.set(item, indexed) }
    if (words.every(word => indexed.text.includes(word))) (words.every(word => indexed.label.includes(word)) ? direct : related).push(item)
  }
  return [...direct, ...related]
}

let lastHit: Element | undefined
export function focusSearchElement(element: Element | null, revealSheet = true) {
  if (!element?.isConnected) return
  const collapsed = element.closest('.side-panel-shell[data-collapsed=true]')
  const toggle = collapsed?.querySelector<HTMLButtonElement>('.side-panel-toggle')
  if (toggle) {
    toggle.click()
    requestAnimationFrame(() => focusSearchElement(element, revealSheet))
    return
  }
  const page = element.closest<HTMLElement>('.m-sheet-page'), sheet = page?.closest<HTMLElement>('[data-sheet]')
  if (revealSheet && page?.hidden && sheet?.dataset.sheet) {
    openSheet(sheet.dataset.sheet, page.dataset.sheetTab ?? 'main')
    requestAnimationFrame(() => focusSearchElement(element, false))
    return
  }
  lastHit?.removeAttribute('data-search-hit')
  lastHit = element
  element.setAttribute('data-search-hit', 'true')
  if (element instanceof HTMLDetailsElement) element.open = true
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true
  }
  // Pannable views handle camera positioning; ordinary lists scroll normally.
  const event = new CustomEvent('sw:search-focus', { bubbles: true, cancelable: true })
  if (element.dispatchEvent(event)) element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' })
  if (element instanceof HTMLElement) element.focus({ preventScroll: true })
}

function pageItems(): SearchItem[] {
  const root = document.querySelector('.app-main') ?? document.querySelector('[data-page-search-root]')
  if (!root) return []
  // Collapsed panels stay searchable, including while their outgoing contents are inert.
  return [...root.querySelectorAll<HTMLElement>('[data-search-title], .bp-node')].filter(el =>
    !el.closest(':is([inert], [hidden]):not(.side-panel-content[hidden], .m-sheet-page[hidden])') &&
    !!(el.dataset.searchTitle || el.querySelector('.bpn-title')?.textContent)).map((el, i) => ({
    id: `page:${el.dataset.searchId ?? i}`, label: el.dataset.searchTitle || el.querySelector('.bpn-title')!.textContent!, detail: el.dataset.searchKind,
    text: el.dataset.searchText ?? el.textContent ?? '', select: () => focusSearchElement(el),
  }))
}

export function SearchButton() {
  useLocale()
  return <Tip content={`${t('search.open')} · Ctrl+F`}><button className="btn ghost icon" aria-label={t('search.open')} onClick={openPageSearch}>
    <Icon name="search" />
  </button></Tip>
}

export function PageSearch() {
  const reading = useReadingZoom('dialog')
  const locale = useLocale()
  const { open, focus, source } = useSearch()
  const view = useUI(s => s.view), gameNonce = useUI(s => s.gameNonce), modal = useUI(s => s.modal)
  const current = source?.view === view ? source : undefined
  const scope = current?.scope ?? view
  const [queries, setQueries] = useState<Record<string, string>>({}), [active, setActive] = useState(0)
  const [fallback, setFallback] = useState<SearchItem[]>([])
  const input = useRef<HTMLInputElement>(null), host = useRef<HTMLDivElement>(null), restore = useRef<HTMLElement | null>(null)
  const query = queries[scope] ?? ''
  const items = useMemo(() => [...(current?.items ?? []), ...fallback], [current, fallback])
  const results = useMemo(() => searchItems(items, query), [items, query])
  const chosen = Math.max(0, Math.min(active, results.length - 1)), page = Math.floor(chosen / 20)
  const close = () => { useSearch.setState({ open: false }); restore.current?.focus({ preventScroll: true }) }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f' && !e.isComposing && !useUI.getState().modal && useUI.getState().view !== 'title') {
        e.preventDefault(); e.stopImmediatePropagation(); openPageSearch()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  useEffect(() => {
    if (!open || modal) return
    restore.current = document.activeElement instanceof HTMLElement && !host.current?.contains(document.activeElement) ? document.activeElement : restore.current
    setFallback(view === 'studio' ? [] : pageItems())
    input.current?.focus(); input.current?.select()
  }, [open, focus, scope, modal, locale])
  useEffect(() => { setActive(0) }, [query, scope])
  useEffect(() => {
    lastHit?.removeAttribute('data-search-hit'); lastHit = undefined
    useSearch.setState({ open: false }); setQueries({})
  }, [view, gameNonce])
  useEffect(() => {
    if (!open) return
    const dismiss = (e: PointerEvent) => { if (!host.current?.contains(e.target as Node)) close() }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [open])
  if (!open || modal || view === 'title') return null
  const pick = (item: SearchItem | undefined) => {
    if (!item) return
    // Do not restore the old focus after navigation has chosen a new target.
    useSearch.setState({ open: false }); item.select(query)
  }
  return <div ref={host} className="page-search panel" role="dialog" aria-label={t('search.title', { page: current?.title ?? t(`nav.${view}`) })} {...reading}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(x => Math.max(0, Math.min(results.length - 1, x + 1))) }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive(x => Math.max(0, x - 1)) }
      if (e.key === 'Enter' && e.target === input.current) { e.preventDefault(); pick(results[chosen]) }
      e.stopPropagation()
    }}>
    <div className="page-search-head"><span>{t('search.title', { page: current?.title ?? t(`nav.${view}`) })}</span>
      <span className="spacer" /><button className="btn ghost icon" aria-label={t('search.close')} onClick={close}><Icon name="close" size={15} /></button></div>
    <input ref={input} className="field" type="search" value={query} maxLength={160} aria-label={t('search.input')} placeholder={t('search.placeholder')}
      onChange={e => setQueries(q => ({ ...q, [scope]: e.target.value }))} />
    <div className="page-search-count dim" aria-live="polite">{query.trim() ? t('search.count', { n: results.length }) : t('search.hint')}</div>
    <div className="page-search-results scroll">
      {results.slice(page * 20, (page + 1) * 20).map((item, i) => <button key={item.id} className={`page-search-result ${page * 20 + i === chosen ? 'on' : ''}`} onClick={() => pick(item)}>
        <span>{item.label}</span>{item.detail && <span className="dim">{item.detail}</span>}
      </button>)}
    </div>
    {results.length > 20 && <div className="page-search-pages"><button className="btn sm" disabled={page === 0} onClick={() => setActive((page - 1) * 20)}>{t('studio.geometry.previousPage')}</button>
      <span className="mono">{page + 1} / {Math.ceil(results.length / 20)}</span><button className="btn sm" disabled={(page + 1) * 20 >= results.length} onClick={() => setActive((page + 1) * 20)}>{t('studio.geometry.nextPage')}</button></div>}
  </div>
}
