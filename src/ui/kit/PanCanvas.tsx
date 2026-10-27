import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t, useLocale } from '../../i18n'
import { Icon } from './Icon'
import { wheelGesture } from './wheelGesture'

/**
 * A draggable, zoomable canvas for content that can exceed its frame.
 * - Drag anywhere (left or middle button) to pan; a short press still clicks what is under it.
 * - Wheel pans (Shift + wheel pans sideways); Ctrl / ⌘ + wheel zooms around the cursor.
 * - Touch: one finger pans, two fingers pinch-zoom.
 * - Content narrower than the frame is centred; the view keeps a margin of content in reach.
 * `fill` lays the content out at the frame width (for wrapping grids); otherwise at its natural width.
 * Changing `resetKey` returns the view home; changing `focus` (a CSS selector) centres that element.
 */
interface View { x: number; y: number; k: number }
const MARGIN = 48
const K_MIN = 0.5, K_MAX = 1.6
const DRAG_PX = 4

export function PanCanvas({ children, fill = false, resetKey, focus, pad = 28, minZoom = K_MIN, className = '' }: {
  children: ReactNode
  fill?: boolean
  resetKey?: unknown
  focus?: { sel: string; nonce: number; align?: 'center' | 'start'; fit?: boolean }
  pad?: number
  minZoom?: number
  className?: string
}) {
  useLocale()
  const vp = useRef<HTMLDivElement>(null)
  const ct = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ vw: 0, vh: 0, cw: 0, ch: 0 })
  const sizeRef = useRef(size)
  const [view, setView] = useState<View>({ x: pad, y: pad, k: 1 })
  const [moved, setMoved] = useState(false)
  const [grabbing, setGrabbing] = useState(false)
  const focusTracking = useRef({ nonce: undefined as number | undefined, follow: true, zoom: 1 })

  const clamp = useCallback((v: View): View => {
    const { vw, vh, cw, ch } = sizeRef.current
    const k = Math.min(K_MAX, Math.max(minZoom, v.k))
    const w = cw * k, h = ch * k
    const x = w + 2 * pad <= vw ? (vw - w) / 2 : Math.min(pad, Math.max(vw - w - pad, v.x))
    const y = h + 2 * pad <= vh ? pad : Math.min(pad, Math.max(vh - h - pad - MARGIN, v.y))
    return { x, y, k }
  }, [pad, minZoom])

  // Track frame and content sizes (layout sizes ignore the transform).
  const measureNow = () => {
    if (!vp.current || !ct.current) return sizeRef.current
    const m = { vw: vp.current.clientWidth, vh: vp.current.clientHeight, cw: ct.current.offsetWidth, ch: ct.current.offsetHeight }
    sizeRef.current = m
    return m
  }
  useLayoutEffect(() => {
    const measure = () => setSize(measureNow())
    measure()
    const ro = new ResizeObserver(measure)
    if (vp.current) ro.observe(vp.current)
    if (ct.current) ro.observe(ct.current)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => { setView(v => clamp(v)) }, [size, clamp])

  // Home view on reset.
  useLayoutEffect(() => { measureNow(); setView(clamp({ x: pad, y: pad, k: 1 })); setMoved(false) }, [resetKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Centre a focused element.
  useEffect(() => {
    if (!focus || !ct.current) return
    const requested = focusTracking.current.nonce !== focus.nonce
    if (requested) focusTracking.current = { nonce: focus.nonce, follow: true, zoom: focusTracking.current.follow ? focusTracking.current.zoom : view.k }
    // Keep an explicitly fitted target visible while headers/panels settle or resize.
    // Manual camera movement ends tracking until the next navigation request.
    if (!focusTracking.current.follow || !requested && !focus.fit) return
    const el = ct.current.querySelector<HTMLElement>(focus.sel)
    if (!el) return
    measureNow()
    const c = ct.current.getBoundingClientRect(), r = el.getBoundingClientRect()
    // Normalize using the transform actually measured in the DOM. A queued
    // resize clamp can change v.k before the updater runs; it is not the scale
    // of these rectangles. This also accounts for an outer CSS zoom.
    const scale = c.width / ct.current.offsetWidth
    if (!(scale > 0) || !r.width || !r.height) return
    const target = { x: (r.left - c.left) / scale, y: (r.top - c.top) / scale, w: r.width / scale, h: r.height / scale }
    setView(v => {
      const { vw, vh } = sizeRef.current
      const k = focus.fit ? Math.min(focusTracking.current.zoom, Math.max(minZoom, Math.min((vw - 2 * pad) / target.w, (vh - 2 * pad) / target.h))) : v.k
      if (focus.align === 'start') {
        return clamp({ k, x: pad - target.x * k, y: pad - target.y * k })
      }
      const cx = target.x + target.w / 2, cy = target.y + target.h / 2
      return clamp({ k, x: vw / 2 - cx * k, y: vh / 2 - cy * k })
    })
  }, [focus?.nonce, size]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const frame = vp.current
    const center = (event: Event) => {
      const el = event.target as Element
      if (!ct.current?.contains(el)) return
      event.preventDefault(); event.stopPropagation()
      focusTracking.current.follow = false
      measureNow()
      const c = ct.current.getBoundingClientRect(), r = el.getBoundingClientRect()
      setView(v => clamp({ k: v.k, x: sizeRef.current.vw / 2 - (r.left - c.left + r.width / 2), y: sizeRef.current.vh / 2 - (r.top - c.top + r.height / 2) }))
    }
    frame?.addEventListener('sw:search-focus', center)
    return () => frame?.removeEventListener('sw:search-focus', center)
  }, [clamp])

  // Wheel: pan, or zoom around the cursor with Ctrl / ⌘ (native listener so it can prevent page zoom).
  useEffect(() => {
    const el = vp.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      focusTracking.current.follow = false
      const wheel = wheelGesture(e, el.clientHeight)
      if (wheel.zoom) {
        const rect = el.getBoundingClientRect()
        const px = e.clientX - rect.left, py = e.clientY - rect.top
        setView(v => {
          const k = Math.min(K_MAX, Math.max(minZoom, v.k * Math.exp(-wheel.delta * 0.0015)))
          return clamp({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k })
        })
      } else {
        setView(v => clamp({ ...v, x: v.x - wheel.dx, y: v.y - wheel.dy }))
      }
      setMoved(true)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [clamp])

  // Drag to pan; a press that travels less than DRAG_PX remains a click.
  const drag = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number; live: boolean } | null>(null)
  const suppressClick = useRef(false)
  // Two fingers: pinch to zoom around their midpoint, while the midpoint pans.
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; mx: number; my: number; v: View } | null>(null)
  const cancelInput = () => { touches.current.clear(); pinch.current = null; drag.current = null; suppressClick.current = false; setGrabbing(false) }
  useEffect(() => {
    const hidden = () => { if (document.hidden) cancelInput() }
    window.addEventListener('blur', cancelInput)
    window.addEventListener('resize', cancelInput)
    window.addEventListener('pagehide', cancelInput)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('blur', cancelInput); window.removeEventListener('resize', cancelInput); window.removeEventListener('pagehide', cancelInput); document.removeEventListener('visibilitychange', hidden) }
  }, [])
  const pinchStart = () => {
    const [a, b] = [...touches.current.values()]
    const rect = vp.current!.getBoundingClientRect()
    pinch.current = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - rect.left, my: (a.y + b.y) / 2 - rect.top, v: clamp(view) }
    drag.current = null
    suppressClick.current = true
    focusTracking.current.follow = false
    setGrabbing(true)
  }
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (e.isPrimary && touches.current.size) cancelInput()
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.current.size === 2) { vp.current?.setPointerCapture(e.pointerId); pinchStart(); return }
      if (touches.current.size > 2 || pinch.current) return
    }
    if (e.button !== 0 && e.button !== 1) return
    const tag = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')
    if (tag) return
    if (e.button === 1) e.preventDefault()
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, live: false }
    suppressClick.current = false
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const p = pinch.current
      if (p && touches.current.size === 2) {
        const [a, b] = [...touches.current.values()]
        const rect = vp.current!.getBoundingClientRect()
        const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top
        const k = Math.min(K_MAX, Math.max(minZoom, p.v.k * (Math.hypot(a.x - b.x, a.y - b.y) / p.d)))
        // Keep the content point under the starting midpoint under the current midpoint.
        const cx = (p.mx - p.v.x) / p.v.k, cy = (p.my - p.v.y) / p.v.k
        setView(clamp({ k, x: mx - cx * k, y: my - cy * k }))
        setMoved(true)
        return
      }
    }
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.live) {
      if (Math.hypot(dx, dy) < DRAG_PX) return
      d.live = true
      focusTracking.current.follow = false
      vp.current?.setPointerCapture(e.pointerId)
      setGrabbing(true)
    }
    setView(v => clamp({ ...v, x: d.vx + dx, y: d.vy + dy }))
    setMoved(true)
  }
  const endDrag = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      touches.current.delete(e.pointerId)
      if (pinch.current) {
        if (touches.current.size === 0) { pinch.current = null; drag.current = null; setGrabbing(false) }
        return
      }
    }
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (d.live) { suppressClick.current = true; vp.current?.releasePointerCapture(e.pointerId) }
    drag.current = null
    setGrabbing(false)
  }
  const onClickCapture = (e: React.MouseEvent) => {
    if (suppressClick.current) { e.stopPropagation(); e.preventDefault(); suppressClick.current = false }
  }

  const home = () => { focusTracking.current.follow = false; setView(clamp({ x: pad, y: pad, k: 1 })); setMoved(false) }
  const shown = clamp(view)
  return (
    <div ref={vp} className={`pan-canvas ${grabbing ? 'grabbing' : ''} ${className}`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={cancelInput}
      onLostPointerCapture={e => {
        // Touch starts with implicit capture on the card under the finger. Its
        // loss bubbles here when dragging transfers capture to this frame.
        if (e.target === e.currentTarget && (touches.current.has(e.pointerId) || drag.current?.id === e.pointerId)) cancelInput()
      }}
      onClickCapture={onClickCapture} onAuxClick={e => e.button === 1 && e.preventDefault()}>
      <div ref={ct} className="pan-content"
        style={{ width: fill ? Math.max(0, size.vw - 2 * pad) : 'max-content', transform: `translate(${shown.x}px, ${shown.y}px) scale(${shown.k})` }}>
        {children}
      </div>
      {(moved || shown.k !== 1) && (
        <button className="pan-home btn sm ghost" onClick={home} onPointerDown={e => e.stopPropagation()}>
          <Icon name="fit" size={13} />{shown.k !== 1 ? `${Math.round(shown.k * 100)}%` : t('canvas.home')}
        </button>
      )}
    </div>
  )
}
