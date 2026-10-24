/**
 * Touch long-press → the app's own context menu, or the element's tooltip when it has no menu.
 *
 * One path for every platform: iOS never fires `contextmenu` on touch and Android fires it late, so the native
 * event is swallowed during a touch press and a synthetic one is dispatched on our own timer instead. React's
 * `onContextMenu` handlers therefore work unchanged. Surfaces that use a long press for something else (the
 * drawing canvas) opt out with `data-longpress="off"`.
 */
import { showTouchTip } from './Tip'

const HOLD_MS = 460
const SLOP_PX = 10

let menuOpenedAt = -1
/** Called by anything that opens a menu or palette in response to `contextmenu`. */
export const noteMenuOpened = () => { menuOpenedAt = performance.now() }

let installed = false
export function installLongPress(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  let press: { id: number; x: number; y: number; target: Element; at: number; timer: number } | null = null
  let swallowClickUntil = 0

  const cancel = () => { if (press) window.clearTimeout(press.timer); press = null }
  const suspend = () => { cancel(); swallowClickUntil = 0 }
  window.addEventListener('blur', suspend)
  window.addEventListener('pagehide', suspend)
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend() })
  const fire = () => {
    const p = press
    if (!p) return
    window.clearTimeout(p.timer)
    press = null
    swallowClickUntil = performance.now() + 700
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 2, buttons: 0, view: window })
    ;(ev as MouseEvent & { swLongPress?: boolean }).swLongPress = true
    p.target.dispatchEvent(ev)
    const opened = menuOpenedAt >= p.at
    const tipped = !opened && showTouchTip(p.target)
    if (opened || tipped) navigator.vibrate?.(8)
  }

  document.addEventListener('pointerdown', e => {
    cancel() // a second finger means pinch, not hold
    if (e.pointerType !== 'touch' || !e.isPrimary) return
    const target = e.target as Element | null
    if (!target || target.closest('[data-longpress="off"], input, textarea, select, [contenteditable="true"]')) return
    // Reading surfaces keep native word selection; their images still get our menu.
    if (target.closest('[data-selectable-text]') && !target.closest('img, canvas, svg[role="img"]')) return
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, target, at: performance.now(), timer: window.setTimeout(fire, HOLD_MS) }
  }, true)
  document.addEventListener('pointermove', e => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP_PX) cancel()
  }, true)
  document.addEventListener('pointerup', e => { if (press && e.pointerId === press.id) cancel() }, true)
  document.addEventListener('pointercancel', e => { if (press && e.pointerId === press.id) cancel() }, true)
  document.addEventListener('contextmenu', e => {
    if ((e as MouseEvent & { swLongPress?: boolean }).swLongPress) return
    // Native long-press menu on touch: swallow it; ours fires now if the press is still being held.
    const fromTouch = press !== null || performance.now() < swallowClickUntil
    if (!fromTouch) return
    if ((e.target as Element | null)?.closest('input, textarea, [contenteditable="true"]')) return
    e.preventDefault()
    e.stopPropagation()
    if (press) fire()
  }, true)
  document.addEventListener('click', e => {
    if (performance.now() < swallowClickUntil) { e.preventDefault(); e.stopPropagation(); swallowClickUntil = 0 }
  }, true)
}
