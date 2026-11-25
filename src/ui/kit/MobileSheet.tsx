import { useRef, type ReactNode } from 'react'
import { create } from 'zustand'
import { useDevice } from './device'
import { sfx } from '../audio/sfx'
import { DisplayActivity } from './DisplayActivity'
import { useReadingZoom } from './readingZoom'
import { Icon } from './Icon'
import { t } from '../../i18n'
import { useUI } from '../store'

/**
 * Side panels on phones: a bottom drawer that rests as a one-line summary bar and opens to most of the
 * screen height. On desktop it renders its content unchanged, so panels keep a single implementation.
 * Several panels of one view can share a drawer as tabs.
 */
export interface SheetTab { id: string; label: ReactNode; content: ReactNode; guide?: string }

interface SheetState {
  open: Record<string, string | null>
  set(id: string, tab: string | null): void
}
export const useSheets = create<SheetState>(set => ({
  open: {},
  set: (id, tab) => set(s => ({ open: { ...s.open, [id]: tab } })),
}))
const unsubscribe = useUI.subscribe((state, previous) => {
  if (state.view !== previous.view) useSheets.setState({ open: {} })
})
if (import.meta.hot) import.meta.hot.dispose(unsubscribe)

/** Open (or with `null` close) a drawer, e.g. so a tutorial step can point inside it. */
export const openSheet = (id: string, tab: string | null = 'main') => useSheets.getState().set(id, tab)

const SWIPE_PX = 24

export function MobileSheet({ id, peek, children, tabs, barAction, readingId, className = '' }: {
  id: string
  /** Summary shown in the resting bar (single-panel drawers). */
  peek?: ReactNode
  children?: ReactNode
  /** Several panels sharing the drawer. */
  tabs?: SheetTab[]
  barAction?: ReactNode
  readingId?: string
  className?: string
}) {
  const reading = useReadingZoom(readingId ?? `sheet.${id}`)
  const mobile = useDevice(d => d.mobile)
  const open = useSheets(s => s.open[id] ?? null)
  const swipe = useRef<{ id: number; y: number; used: boolean } | null>(null)
  if (!mobile) return <>{tabs ? tabs.map(tb => <Frag key={tb.id}>{tb.content}</Frag>) : children}</>

  const list = tabs ?? [{ id: 'main', label: peek, content: children }]
  const active = list.find(x => x.id === open) ?? null
  const toggle = (tab: string) => { sfx('soft'); openSheet(id, open === tab ? null : tab) }
  const onDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) { swipe.current = null; return }
    swipe.current = { id: e.pointerId, y: e.clientY, used: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onUp = (e: React.PointerEvent, tab: string) => {
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    const dy = e.clientY - s.y
    if (dy < -SWIPE_PX && !open) { s.used = true; sfx('soft'); openSheet(id, tab) }
    else if (dy > SWIPE_PX && open) { s.used = true; sfx('soft'); openSheet(id, null) }
  }
  const onClick = (tab: string) => { if (swipe.current?.used) { swipe.current = null; return } swipe.current = null; toggle(tab) }
  return (
    <div className={`m-sheet ${active ? 'open' : ''} ${tabs ? 'tabbed' : ''} ${className}`} data-sheet={id}>
      <div className="m-sheet-bar">
        <i className="m-grip" aria-hidden="true" />
        {list.map(tb => (
          <button key={tb.id} data-guide={tb.guide} className={`m-sheet-tab ${active?.id === tb.id ? 'on' : ''}`} aria-expanded={active?.id === tb.id}
            aria-controls={`sheet-${id}-${tb.id}`} onPointerDown={onDown} onPointerUp={e => onUp(e, tb.id)} onPointerCancel={() => { swipe.current = null }} onClick={() => onClick(tb.id)}>
            {tb.label}
          </button>
        ))}
        {active ? <button type="button" className="m-sheet-close" aria-label={t('common.close')}
          aria-controls={`sheet-${id}-${active.id}`} onClick={() => toggle(active.id)}><Icon name="close" size={18} /></button> : barAction}
      </div>
      <div className="m-sheet-body" {...reading}>
        {list.map(tb => <div key={tb.id} id={`sheet-${id}-${tb.id}`} className="m-sheet-page" data-sheet-tab={tb.id}
          hidden={active?.id !== tb.id} inert={id === 'bp' && active?.id !== tb.id}>
          <DisplayActivity active={active?.id === tb.id}>{tb.content}</DisplayActivity>
        </div>)}
      </div>
    </div>
  )
}
function Frag({ children }: { children: ReactNode }) { return <>{children}</> }
