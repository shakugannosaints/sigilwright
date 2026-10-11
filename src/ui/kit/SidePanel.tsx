import { useRef, type CSSProperties, type ReactNode } from 'react'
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
  const blueprint = ['blueprint.left', 'blueprint.right'] as const
  const expanded = blueprint.map(id => panelPreference(saved, id)).filter(pref => !pref.collapsed)
  const total = expanded.reduce((sum, pref) => sum + pref.width, 0)
  const reserved = 200 + (2 - expanded.length) * 26
  for (const side of ['left', 'right']) {
    const id = `${view}.${side}` as PanelId
    if (!(id in PANEL_DEFAULTS)) continue
    const pref = panelPreference(saved, id)
    style[`--dock-${side}-width`] = pref.collapsed ? '26px' : view === 'blueprint'
      ? `min(${pref.width}px, max(120px, calc((100vw / var(--ui-scale) - ${reserved}px) * ${pref.width / total})))`
      : id === 'studio.left' ? `${pref.width}px`
        : `min(${pref.width}px, max(120px, calc(100vw / var(--ui-scale) - 200px)))`
  }
  return style as CSSProperties
}

/** Desktop chrome; mobile keeps the existing drawers and their touch gestures. */
export function SidePanel({ id, title, children }: { id: PanelId; title: string; children: ReactNode }) {
  const reading = useReadingZoom(`panel.${id}`)
  useLocale()
  const mobile = useDevice(s => s.mobile)
  const saved = useUI(s => s.settings.panels)
  const pref = panelPreference(saved, id), spec = PANEL_DEFAULTS[id]
  const side = id.endsWith('.left') ? 'left' : 'right'
  const host = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; width: number; scale: number; next: number; min: number; max: number; root: HTMLElement; initial: string } | null>(null)
  const write = (width: number, collapsed = pref.collapsed) => {
    const state = useUI.getState()
    state.setSettings({ panels: { ...state.settings.panels, [id]: { width, collapsed } } })
  }
  const finish = (cancel = false) => {
    const state = drag.current
    if (!state) return
    drag.current = null
    state.root.style.setProperty(`--dock-${side}-width`, cancel ? state.initial : `${state.next}px`)
    if (!cancel) write(state.next)
  }
  if (mobile) return <>{children}</>
  return <div ref={host} className={`side-panel-shell side-${side}`} data-panel={id} data-collapsed={pref.collapsed}>
    <div className="side-panel-content" hidden={pref.collapsed} {...(id === 'studio.left' ? {} : reading)}>
      <DisplayActivity active={!pref.collapsed}>{children}</DisplayActivity>
    </div>
    <button className="side-panel-toggle" aria-label={t(pref.collapsed ? 'layout.panel.expand' : 'layout.panel.collapse', { name: title })}
      title={t(pref.collapsed ? 'layout.panel.expand' : 'layout.panel.collapse', { name: title })} aria-expanded={!pref.collapsed} data-guide-panel={title}
      onKeyDown={e => e.stopPropagation()}
      onClick={() => write(pref.width, !pref.collapsed)}>
      <Icon name={(side === 'left') !== pref.collapsed ? 'chevronLeft' : 'chevronRight'} size={14} />
      {pref.collapsed && <span>{title}</span>}
    </button>
    {!pref.collapsed && spec.min !== spec.max && <div className="side-panel-resize" role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label={t('layout.panel.resize', { name: title })} aria-valuemin={spec.min} aria-valuemax={spec.max} aria-valuenow={pref.width}
      title={t('layout.panel.resizeHelp')} onDoubleClick={() => write(spec.width)}
      onKeyDown={e => {
        const direction = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (direction) { e.preventDefault(); e.stopPropagation(); write(Math.max(spec.min, Math.min(spec.max, pref.width + direction * (side === 'left' ? 10 : -10)))) }
        if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); write(spec.width) }
      }}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault(); e.stopPropagation()
        const root = host.current!.closest<HTMLElement>('[data-panel-layout]')!
        const scale = Number(getComputedStyle(root).getPropertyValue('--ui-scale')) || 1
        const width = host.current!.getBoundingClientRect().width / scale
        const peer = id.startsWith('blueprint.') ? root.querySelector<HTMLElement>(`[data-panel="blueprint.${side === 'left' ? 'right' : 'left'}"]`) : null
        const max = Math.min(spec.max, Math.max(120, window.innerWidth / scale - 200 - (peer?.getBoundingClientRect().width ?? 0) / scale))
        drag.current = { x: e.clientX, width, next: width, scale, min: Math.min(spec.min, max), max, root, initial: root.style.getPropertyValue(`--dock-${side}-width`) }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={e => {
        const state = drag.current
        if (!state) return
        const width = state.width + (e.clientX - state.x) / state.scale * (side === 'left' ? 1 : -1)
        state.next = Math.round(Math.max(state.min, Math.min(state.max, width)))
        state.root.style.setProperty(`--dock-${side}-width`, `${state.next}px`)
      }} onPointerUp={() => finish()} onPointerCancel={() => finish(true)} onLostPointerCapture={() => finish(true)} />}
  </div>
}
