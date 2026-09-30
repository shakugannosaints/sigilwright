import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../../i18n'
import { Icon } from './Icon'

/**
 * A draggable, zoomable canvas for content that can exceed its frame.
 * - Drag anywhere (left or middle button) to pan; a short press still clicks what is under it.
 * - Wheel pans (Shift + wheel pans sideways); Ctrl / ⌘ + wheel zooms around the cursor.
 * - Content narrower than the frame is centred; the view keeps a margin of content in reach.
 * `fill` lays the content out at the frame width (for wrapping grids); otherwise at its natural width.
 * Changing `resetKey` returns the view home; changing `focus` (a CSS selector) centres that element.
 */
interface View { x: number; y: number; k: number }
const MARGIN = 48
const K_MIN = 0.5, K_MAX = 1.6
const DRAG_PX = 4

export function PanCanvas({ children, fill = false, resetKey, focus, pad = 28, className = '' }: {
  children: ReactNode
  fill?: boolean
  resetKey?: unknown
  focus?: { sel: string; nonce: number; align?: 'center' | 'start' }
  pad?: number
  className?: string
}) {
  const vp = useRef<HTMLDivElement>(null)
  const ct = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ vw: 0, vh: 0, cw: 0, ch: 0 })
  const sizeRef = useRef(size)
  const [view, setView] = useState<View>({ x: pad, y: pad, k: 1 })
  const [moved, setMoved] = useState(false)
  const [grabbing, setGrabbing] = useState(false)

  const clamp = useCallback((v: View): View => {
    const { vw, vh, cw, ch } = sizeRef.current
    const k = Math.min(K_MAX, Math.max(K_MIN, v.k))
    const w = cw * k, h = ch * k
    const x = w + 2 * pad <= vw ? (vw - w) / 2 : Math.min(pad, Math.max(vw - w - pad, v.x))
    const y = h + 2 * pad <= vh ? pad : Math.min(pad, Math.max(vh - h - pad - MARGIN, v.y))
    return { x, y, k }
  }, [pad])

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
    const el = ct.current.querySelector<HTMLElement>(focus.sel)
    if (!el) return
    measureNow()
    const c = ct.current.getBoundingClientRect(), r = el.getBoundingClientRect()
    setView(v => {
      const { vw, vh } = sizeRef.current
      if (focus.align === 'start') {
        const lx = (r.left - c.left - v.x) / v.k, ly = (r.top - c.top - v.y) / v.k
        return clamp({ k: v.k, x: pad - lx * v.k, y: pad - ly * v.k })
      }
      const cx = (r.left - c.left + r.width / 2) / v.k, cy = (r.top - c.top + r.height / 2) / v.k
      return clamp({ k: v.k, x: vw / 2 - cx * v.k, y: vh / 2 - cy * v.k })
    })
  }, [focus?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  // Wheel: pan, or zoom around the cursor with Ctrl / ⌘ (native listener so it can prevent page zoom).
  useEffect(() => {
    const el = vp.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        const px = e.clientX - rect.left, py = e.clientY - rect.top
        setView(v => {
          const k = Math.min(K_MAX, Math.max(K_MIN, v.k * Math.exp(-e.deltaY * unit * 0.0015)))
          return clamp({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k })
        })
      } else {
        const dx = (e.shiftKey ? e.deltaY : e.deltaX) * unit, dy = (e.shiftKey ? 0 : e.deltaY) * unit
        setView(v => clamp({ ...v, x: v.x - dx, y: v.y - dy }))
      }
      setMoved(true)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [clamp])

  // Drag to pan; a press that travels less than DRAG_PX remains a click.
  const drag = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number; live: boolean } | null>(null)
  const suppressClick = useRef(false)
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return
    const tag = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')
    if (tag) return
    if (e.button === 1) e.preventDefault()
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, live: false }
    suppressClick.current = false
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.live) {
      if (Math.hypot(dx, dy) < DRAG_PX) return
      d.live = true
      vp.current?.setPointerCapture(e.pointerId)
      setGrabbing(true)
    }
    setView(v => clamp({ ...v, x: d.vx + dx, y: d.vy + dy }))
    setMoved(true)
  }
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (d.live) { suppressClick.current = true; vp.current?.releasePointerCapture(e.pointerId) }
    drag.current = null
    setGrabbing(false)
  }
  const onClickCapture = (e: React.MouseEvent) => {
    if (suppressClick.current) { e.stopPropagation(); e.preventDefault(); suppressClick.current = false }
  }

  const home = () => { setView(clamp({ x: pad, y: pad, k: 1 })); setMoved(false) }
  const shown = clamp(view)
  return (
    <div ref={vp} className={`pan-canvas ${grabbing ? 'grabbing' : ''} ${className}`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
      onClickCapture={onClickCapture} onAuxClick={e => e.button === 1 && e.preventDefault()}>
      <div ref={ct} className="pan-content"
        style={{ width: fill ? Math.max(0, size.vw - 2 * pad) : 'max-content', transform: `translate(${shown.x}px, ${shown.y}px) scale(${shown.k})` }}>
        {children}
      </div>
      {moved && (
        <button className="pan-home btn sm ghost" onClick={home} onPointerDown={e => e.stopPropagation()}>
          <Icon name="fit" size={13} />{shown.k !== 1 ? `${Math.round(shown.k * 100)}%` : t('canvas.home')}
        </button>
      )}
    </div>
  )
}
