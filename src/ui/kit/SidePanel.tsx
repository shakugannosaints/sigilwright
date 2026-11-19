import { Tip } from './Tip'
import { useCallback, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { t, useLocale } from '../../i18n'
import { useUI, type View } from '../store'
import { useDevice } from './device'
import { DisplayActivity } from './DisplayActivity'
import { Icon } from './Icon'
import { PANEL_DEFAULTS, panelPreference, type PanelId } from './panelLayout'
import './sidePanel.css'
import { useReadingZoom } from './readingZoom'

export function usePanelLayout(view: View): CSSProperties {
  const saved = useUI(s => s.settings.panels)
  const style: Record<string, string> = {}
  for (const side of ['left', 'right']) {
    const id = `${view}.${side}` as PanelId
    if (!(id in PANEL_DEFAULTS)) continue
    const pref = panelPreference(saved, id)
    const width = `--dock-${side}-width`
    if (view === 'blueprint') {
      const peer = panelPreference(saved, side === 'left' ? 'blueprint.right' : 'blueprint.left')
      const reserved = 200 + (peer.collapsed ? 26 : 0)
      const share = peer.collapsed ? 1 : pref.width / (pref.width + peer.width)
      const openWidth = `min(${pref.width}px, max(120px, calc((100vw / var(--ui-scale) - ${reserved}px) * ${share})))`
      style[width] = pref.collapsed ? '26px' : openWidth
      // Keep rows at their open width as the panel slides behind its edge.
      style[`--bp-${side}-content-width`] = pref.collapsed ? openWidth : `var(${width})`
    } else {
      style[width] = pref.collapsed ? '26px' : id === 'studio.left' ? `${pref.width}px`
        : `min(${pref.width}px, max(120px, calc(100vw / var(--ui-scale) - 200px)))`
    }
  }
  return style as CSSProperties
}

/** Desktop chrome; mobile keeps the existing drawers and their touch gestures. */
export function SidePanel({ id, title, children, readingId }: { id: PanelId; title: string; children: ReactNode; readingId?: string }) {
  const reading = useReadingZoom(readingId ?? `panel.${id}`)
  useLocale()
  const mobile = useDevice(s => s.mobile)
  const saved = useUI(s => s.settings.panels)
  const pref = panelPreference(saved, id), spec = PANEL_DEFAULTS[id]
  const side = id.endsWith('.left') ? 'left' : 'right'
  const blueprint = id.startsWith('blueprint.')
  const host = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; width: number; scale: number; next: number; min: number; max: number; root: HTMLElement; initial: string } | null>(null)
  const write = (width: number, collapsed = pref.collapsed) => {
    const state = useUI.getState()
    state.setSettings({ panels: { ...state.settings.panels, [id]: { width, collapsed } } })
  }
  const releaseDrag = useCallback(() => {
    const state = drag.current
    if (!state) return
    drag.current = null
    state.root.style.setProperty(`--dock-${side}-width`, state.initial)
    if (blueprint) delete state.root.dataset.panelResizing
  }, [blueprint, side])
  // Rotating into the mobile layout can remove the captured handle before pointerup.
  useLayoutEffect(() => releaseDrag, [releaseDrag, mobile, pref.collapsed])
  const commitDrag = () => {
    const state = drag.current
    if (!state) return
    releaseDrag()
    write(state.next)
  }
  if (mobile) return <>{children}</>
  const toggleLabel = t(pref.collapsed ? 'layout.panel.expand' : 'layout.panel.collapse', { name: title })
  return <div ref={host} className={`side-panel-shell side-${side}`} data-panel={id} data-collapsed={pref.collapsed}>
    <div className="side-panel-content" hidden={pref.collapsed} inert={blueprint && pref.collapsed} {...(id === 'studio.left' ? {} : reading)}>
      <DisplayActivity active={!pref.collapsed}>{children}</DisplayActivity>
    </div>
    <Tip content={toggleLabel}>
      <button className="side-panel-toggle" aria-expanded={!pref.collapsed} data-guide-panel={title}
        onKeyDown={e => e.stopPropagation()}
        onClick={() => write(pref.width, !pref.collapsed)}>
        <Icon name={(side === 'left') !== pref.collapsed ? 'chevronLeft' : 'chevronRight'} size={14} />
        {pref.collapsed && <span>{title}</span>}
      </button>
    </Tip>
    {!pref.collapsed && spec.min !== spec.max && <Tip content={t('layout.panel.resizeHelp')}><div className="side-panel-resize" role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label={t('layout.panel.resize', { name: title })} aria-valuemin={spec.min} aria-valuemax={spec.max} aria-valuenow={pref.width} onDoubleClick={() => write(spec.width)}
      onKeyDown={e => {
        const direction = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (direction) { e.preventDefault(); e.stopPropagation(); write(Math.max(spec.min, Math.min(spec.max, pref.width + direction * (side === 'left' ? 10 : -10)))) }
        if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); write(spec.width) }
      }}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault(); e.stopPropagation()
        const root = host.current!.closest<HTMLElement>('[data-panel-layout]')!
        if (blueprint) root.dataset.panelResizing = side
        const scale = Number(getComputedStyle(root).getPropertyValue('--ui-scale')) || 1
        const width = host.current!.getBoundingClientRect().width / scale
        const peer = blueprint ? root.querySelector<HTMLElement>(`[data-panel="blueprint.${side === 'left' ? 'right' : 'left'}"]`) : null
        const max = Math.min(spec.max, Math.max(120, window.innerWidth / scale - 200 - (peer?.getBoundingClientRect().width ?? 0) / scale))
        drag.current = { x: e.clientX, width, next: width, scale, min: Math.min(spec.min, max), max, root, initial: root.style.getPropertyValue(`--dock-${side}-width`) }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={e => {
        const state = drag.current
        if (!state) return
        const width = state.width + (e.clientX - state.x) / state.scale * (side === 'left' ? 1 : -1)
        state.next = Math.round(Math.max(state.min, Math.min(state.max, width)))
        state.root.style.setProperty(`--dock-${side}-width`, `${state.next}px`)
      }} onPointerUp={commitDrag} onPointerCancel={releaseDrag} onLostPointerCapture={releaseDrag} /></Tip>}
  </div>
}
