import { createContext } from 'react'

export const SKINS = ['default', 'brass', 'blueprint', 'obsidian'] as const
export type Skin = typeof SKINS[number]
export const SETTINGS_KEY = 'sigilwright.settings.v1'
export const SkinContext = createContext<Skin>('default')

export function normalizeSkin(value: unknown): Skin {
  return SKINS.find(skin => skin === value) ?? 'default'
}

/** Apply before notifying renderers that resolve CSS ink into bitmap pixels. */
export function applySkin(skin: Skin) {
  const root = document.documentElement
  if (skin === 'default') delete root.dataset.skin
  else root.dataset.skin = skin
  const palette = getComputedStyle(root)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.getPropertyValue('--skin-paper').trim() || '#0b0e1a')
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', palette.getPropertyValue('--skin-scheme').trim() || 'dark')
}
