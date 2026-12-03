import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t, useLocale } from '../../i18n'
import { Icon } from './Icon'
import { wheelGesture } from './wheelGesture'

/**
 * A draggable, zoomable canvas for content that can exceed its frame.
 * - Drag anywhere (left or middle button) to pan; a short press still clicks what is under it.
 * - Wheel pans by default, or zooms around the cursor with zoomOnWheel.
 * - Shift + wheel pans sideways; Ctrl / ⌘ + wheel always zooms.
 * - Touch: one finger pans, two fingers pinch-zoom.
 * - Content narrower than the frame is centred; the view keeps a margin of content in reach.
 * `fill` lays the content out at the frame width (for wrapping grids); otherwise at its natural width.
 * Changing `resetKey` returns the view home; changing `focus` (a CSS selector) centres that element.
 */
interface View { x: number; y: number; k: number }
const transformOf = (v: View) => `translate(${v.x}px, ${v.y}px) scale(${v.k})`
function displayedView(el: HTMLElement): View {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
  return { x: matrix.e, y: matrix.f, k: matrix.a }
}
const MARGIN = 48
const K_MIN = 0.5, K_MAX = 1.6
const DRAG_PX = 4

export function PanCanvas({ children, fill = false, resetKey, focus, smoothFocus = false, pad = 28, minZoom = K_MIN, zoomOnWheel = false, className = '' }: {
  children: ReactNode
  fill?: boolean
  resetKey?: unknown
  focus?: { sel: string; nonce: number; align?: 'center' | 'start'; fit?: boolean }
  /** Animate navigation after the initial focus. */
  smoothFocus?: boolean
  pad?: number
  minZoom?: number
  zoomOnWheel?: boolean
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
  const motion = useRef<{ animation: Animation; destination: View } | null>(null)
  const stopMotion = useCallback(() => { motion.current?.animation.cancel(); motion.current = null }, [])
  const interruptMotion = useCallback(() => {
    if (!motion.current || !ct.current) return
    const current = displayedView(ct.current)
    stopMotion()
    setView(current)
    focusTracking.current.follow = false
    return current
  }, [stopMotion])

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
  useLayoutEffect(() => {
    focusTracking.current = { nonce: undefined, follow: true, zoom: 1 }
    measureNow(); setView(clamp({ x: pad, y: pad, k: 1 })); setMoved(false)
    return stopMotion
  }, [resetKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const centerOn = useCallback((el: Element, animate: boolean, fitZoom?: number, align: 'center' | 'start' = 'center') => {
    const content = ct.current!
    const { vw, vh } = measureNow()
    const c = content.getBoundingClientRect(), r = el.getBoundingClientRect()
    const scale = c.width / content.offsetWidth // Includes outer CSS zoom and any in-flight canvas transform.
    if (!(scale > 0) || !r.width || !r.height || !vw || !vh) return
    const from = displayedView(content)
    const x = (r.left - c.left) / scale, y = (r.top - c.top) / scale, w = r.width / scale, h = r.height / scale
    const k = fitZoom === undefined ? from.k : Math.min(fitZoom, Math.max(minZoom, Math.min((vw - 2 * pad) / w, (vh - 2 * pad) / h)))
    const to = clamp(align === 'start' ? { k, x: pad - x * k, y: pad - y * k }
      : { k, x: vw / 2 - (x + w / 2) * k, y: vh / 2 - (y + h / 2) * k })
    const smooth = smoothFocus && animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ongoing = motion.current?.destination
    if (smooth && ongoing && Math.abs(ongoing.x - to.x) < 0.5 && Math.abs(ongoing.y - to.y) < 0.5 && Math.abs(ongoing.k - to.k) < 0.001) return
    stopMotion()
    setView(to)
    const distance = Math.hypot(to.x - from.x, to.y - from.y, (to.k - from.k) * Math.min(vw, vh))
    if (!smooth || distance < 2) return
    const animation = content.animate([{ transform: transformOf(from) }, { transform: transformOf(to) }], {
      duration: Math.min(620, 210 + 0.17 * distance), easing: 'cubic-bezier(.42, 0, .24, 1)',
    })
    motion.current = { animation, destination: to }
    animation.onfinish = () => { if (motion.current?.animation === animation) motion.current = null }
  }, [clamp, minZoom, pad, smoothFocus, stopMotion])

  useLayoutEffect(() => {
    if (!focus || !ct.current) return
    const previous = focusTracking.current
    const requested = previous.nonce !== focus.nonce
    // An explicit fit follows resizing until the player takes the camera.
    if (!requested && !(previous.follow && focus.fit)) return
    const el = ct.current.querySelector(focus.sel)
    if (!el) return
    if (requested) focusTracking.current = { nonce: focus.nonce, follow: true, zoom: previous.follow ? previous.zoom : displayedView(ct.current).k }
    centerOn(el, requested ? previous.nonce !== undefined : !!motion.current, focus.fit ? focusTracking.current.zoom : undefined, focus.align)
  }, [focus, size, centerOn])

  useEffect(() => {
    const frame = vp.current
    const center = (event: Event) => {
      const el = event.target as Element
      if (!ct.current?.contains(el)) return
      event.preventDefault(); event.stopPropagation()
      focusTracking.current.follow = false
      centerOn(el, true)
    }
    frame?.addEventListener('sw:search-focus', center)
    return () => frame?.removeEventListener('sw:search-focus', center)
  }, [centerOn])

  // A native listener can prevent browser zoom.
  useEffect(() => {
    const el = vp.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      interruptMotion()
      focusTracking.current.follow = false
      const wheel = wheelGesture(e, el.clientHeight, zoomOnWheel)
      if (wheel.zoom) {
        const rect = el.getBoundingClientRect()
        const scale = rect.width / el.offsetWidth
        const px = (e.clientX - rect.left) / scale, py = (e.clientY - rect.top) / scale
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
  }, [clamp, interruptMotion, minZoom, zoomOnWheel])

  // Drag to pan; a press that travels less than DRAG_PX remains a click.
  const drag = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number; live: boolean } | null>(null)
  const suppressClick = useRef(false)
  // Two fingers: pinch to zoom around their midpoint, while the midpoint pans.
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; mx: number; my: number; v: View } | null>(null)
  const cancelInput = () => { touches.current.clear(); pinch.current = null; drag.current = null; suppressClick.current = false; setGrabbing(false) }
  useEffect(() => {
    const leave = () => { interruptMotion(); cancelInput() }
    const hidden = () => { if (document.hidden) leave() }
    window.addEventListener('blur', leave)
    window.addEventListener('resize', cancelInput)
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('blur', leave); window.removeEventListener('resize', cancelInput); window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', hidden) }
  }, [interruptMotion])
  const pinchStart = (current: View) => {
    const [a, b] = [...touches.current.values()]
    const rect = vp.current!.getBoundingClientRect()
    pinch.current = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - rect.left, my: (a.y + b.y) / 2 - rect.top, v: clamp(current) }
    drag.current = null
    suppressClick.current = true
    focusTracking.current.follow = false
    setGrabbing(true)
  }
  const onPointerDown = (e: React.PointerEvent) => {
    const current = interruptMotion() ?? view
    if (e.pointerType === 'touch') {
      if (e.isPrimary && touches.current.size) cancelInput()
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.current.size === 2) { vp.current?.setPointerCapture(e.pointerId); pinchStart(current); return }
      if (touches.current.size > 2 || pinch.current) return
    }
    if (e.button !== 0 && e.button !== 1) return
    const tag = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')
    if (tag) return
    if (e.button === 1) e.preventDefault()
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: current.x, vy: current.y, live: false }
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

  const home = () => { stopMotion(); focusTracking.current.follow = false; setView(clamp({ x: pad, y: pad, k: 1 })); setMoved(false) }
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
        style={{ width: fill ? Math.max(0, size.vw - 2 * pad) : 'max-content', transform: transformOf(shown) }}>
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
