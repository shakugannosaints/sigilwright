import type { SteamWeekly } from './weekly/steamWeekly'
import type { Locale } from '../i18n/locales'

interface DesktopHost {
  menuReady?: Promise<void>
  steamLocale?: Locale
  reconnectSteam?: () => Promise<'unavailable' | 'cancelled' | 'saveFailed' | 'switching'>
  steam?: SteamWeekly & { achievements(major: number, curios: number, extraCurios: number, melody: boolean): Promise<void> }
  cloud?: { read(slot: number): Promise<string | null>; write(slot: number, value: string): Promise<void> }
  fullscreen(enabled: boolean): Promise<boolean>
  isFullscreen(): Promise<boolean>
  setLocale?(locale: Locale): void
  quit(): void
  onPower(listener: (state: 'suspend' | 'resume') => void): void
  onQuitRequest(save: (stopping: boolean) => Promise<void>): void
}

declare global {
  interface Window { sigilwrightDesktop?: DesktopHost }
}

export const desktop = typeof window === 'undefined' ? undefined : window.sigilwrightDesktop
