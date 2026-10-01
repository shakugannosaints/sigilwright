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
  setPref(p: LayoutPref): void
  refresh(): void
}

const resolve = (pref: LayoutPref) => (pref === 'auto' ? detectPhone() : pref === 'mobile')

export const useDevice = create<DeviceState>((set, get) => ({
  pref: 'auto',
  mobile: resolve('auto'),
  touch: detectTouch(),
  landscape: typeof window !== 'undefined' && window.innerWidth > window.innerHeight,
  setPref: pref => { set({ pref }); get().refresh() },
  refresh: () => {
    const mobile = resolve(get().pref)
    const touch = detectTouch()
    const landscape = window.innerWidth > window.innerHeight
    const s = get()
    if (s.mobile !== mobile || s.touch !== touch || s.landscape !== landscape) set({ mobile, touch, landscape })
    setTextVariant(mobile ? 'm' : null)
    const root = document.documentElement
    root.classList.toggle('is-mobile', mobile)
    root.classList.toggle('is-touch', touch)
    root.classList.toggle('is-landscape', mobile && landscape)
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
  matchMedia('(pointer: coarse)').addEventListener?.('change', r)
  r()
}
