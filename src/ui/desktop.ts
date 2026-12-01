import type { SteamWeekly } from './weekly/steamWeekly'

interface DesktopHost {
  steam?: SteamWeekly
  fullscreen(enabled: boolean): Promise<boolean>
  isFullscreen(): Promise<boolean>
  quit(): void
  onPower(listener: (state: 'suspend' | 'resume') => void): void
  onQuitRequest(save: () => Promise<void>): void
}

declare global {
  interface Window { sigilwrightDesktop?: DesktopHost }
}

export const desktop = typeof window === 'undefined' ? undefined : window.sigilwrightDesktop
