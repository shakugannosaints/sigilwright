import { setTextVariant } from '../../i18n'
import { create } from 'zustand'

/** Layout preference: follow the device, or force one layout. */
export type LayoutPref = 'auto' | 'desktop' | 'mobile'

/** Phone screens: a coarse pointer on a short side under this, or any viewport narrower than MOBILE_VW. */
const PHONE_SHORT_SIDE = 820
const MOBILE_VW = 720

const mq = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches

/** Whether the device itself looks like a phone (independent of the user's layout preference). */
export function detectPhone(): boolean {
  if (typeof window === 'undefined') return false
  const short = Math.min(window.screen?.width ?? window.innerWidth, window.screen?.height ?? window.innerHeight)
  return (mq('(pointer: coarse)') && short < PHONE_SHORT_SIDE) || window.innerWidth < MOBILE_VW
}

/** Power saving suits phones and machines with few cores (thin laptops, older desktops). */
export function detectLowPower(): boolean {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined
  return detectPhone() || (cores !== undefined && cores > 0 && cores <= 4)
}
/** Whether the primary input is touch (tablets included). */
export const detectTouch = () => mq('(pointer: coarse)') || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !mq('(pointer: fine)'))

interface DeviceState {
  pref: LayoutPref
  /** The phone layout is in use. */
  mobile: boolean
  /** Primary input is touch. */
  touch: boolean
  /** Landscape phone: short height, so sheets and bars stay slim. */
  landscape: boolean
  short: boolean
  viewport: { width: number; height: number; top: number; left: number; keyboard: boolean }
  setPref(p: LayoutPref): void
  refresh(): void
}

const resolve = (pref: LayoutPref) => pref === 'auto'
  ? detectPhone() || (detectTouch() && typeof window !== 'undefined' && window.innerWidth < 1024)
  : pref === 'mobile'

export function visibleViewport() {
  const v = typeof window !== 'undefined' ? window.visualViewport : undefined
  const width = v?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 800)
  const height = v?.height ?? (typeof window !== 'undefined' ? window.innerHeight : 600)
  const editing = typeof document !== 'undefined' && document.activeElement?.matches('input:not([type=range]):not([type=checkbox]), textarea, [contenteditable=true]')
  const keyboard = !!editing && (window.innerHeight - height > 120 || height < (window.screen?.height ?? height) * .65)
  return { width, height, top: v?.offsetTop ?? 0, left: v?.offsetLeft ?? 0, keyboard }
}

export const useDevice = create<DeviceState>((set, get) => ({
  pref: 'auto',
  mobile: resolve('auto'),
  touch: detectTouch(),
  landscape: typeof window !== 'undefined' && window.innerWidth > window.innerHeight,
  short: typeof window !== 'undefined' && window.innerHeight <= 500,
  viewport: visibleViewport(),
  setPref: pref => { set({ pref }); get().refresh() },
  refresh: () => {
    const mobile = resolve(get().pref)
    const touch = detectTouch()
    const viewport = visibleViewport()
    const landscape = viewport.keyboard ? get().landscape : window.innerWidth > window.innerHeight
    const short = !viewport.keyboard && window.innerHeight <= 500
    const s = get()
    if (s.mobile !== mobile || s.touch !== touch || s.landscape !== landscape || s.short !== short || JSON.stringify(s.viewport) !== JSON.stringify(viewport)) set({ mobile, touch, landscape, short, viewport })
    setTextVariant(mobile ? 'm' : null)
    const root = document.documentElement
    root.classList.toggle('is-mobile', mobile)
    root.classList.toggle('is-touch', touch)
    root.classList.toggle('is-landscape', mobile && landscape)
    root.classList.toggle('is-short', mobile && short)
    root.classList.toggle('keyboard-open', viewport.keyboard)
    root.style.setProperty('--visible-height', `${viewport.height}px`)
    root.style.setProperty('--visible-top', `${viewport.top}px`)
  },
}))

/** Non-hook read for event handlers and helpers. */
export const isMobile = () => useDevice.getState().mobile

let installed = false
/** Keep the device state in step with rotation and window changes. */
export function installDeviceWatch(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  const r = () => useDevice.getState().refresh()
  window.addEventListener('resize', r)
  window.addEventListener('orientationchange', r)
  window.visualViewport?.addEventListener('resize', r)
  window.visualViewport?.addEventListener('scroll', r)
  document.addEventListener('focusin', r)
  document.addEventListener('focusout', r)
  const reveal = () => {
    r()
    const el = document.activeElement
    if (useDevice.getState().viewport.keyboard && el instanceof HTMLElement) el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  window.visualViewport?.addEventListener('resize', reveal)
  matchMedia('(pointer: coarse)').addEventListener?.('change', r)
  r()
}
