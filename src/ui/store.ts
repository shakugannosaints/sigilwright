import { setSigilPreviews, setWikiPreviews } from './kit/PreviewPolicy'
import { isMobile, type LayoutPref } from './kit/device'
import { create } from 'zustand'
import { useEffect, useReducer, useRef } from 'react'
import { game, onGameReplaced, onSaveSlotsChanged, setSpeedrunPaused, setTitleActive, enterPreparedGame, needsPreparedGame, canPlaySave, getEntryProgress, isWeeklyWorkshop, setPreciseOfflineSettlement } from './runtime'
import { clearGuideFacts, guideFact } from './guide/facts'
import { setNumberFormat, type NumberFormat } from '../core/math/format'
import { defaultLibraryQuery, type LibraryQuery } from './blueprint/libraryQuery'
import type { StarSky } from '../core/economy/types'
import type { ResetLayer } from '../core/economy/reset'
import type { PerformanceSample } from '../core/performance'
import { useDisplayActive } from './kit/DisplayActivity'
import { setLocale, normalizeLocale, type Locale } from '../i18n'
import { normalizePanels, type PanelPreferences } from './kit/panelLayout'
import { normalizeReadingZoom, type ReadingZoom } from './kit/wheelGesture'
import { applySkin, normalizeSkin, SETTINGS_KEY, type Skin } from './skin'
import { desktop } from './desktop'
import { loadExtendedCatalog } from '../i18n/extendedCatalogs'
import { followsSteamLanguage, initialLocale } from '../i18n/locales'

export type View = 'title' | 'blueprint' | 'studio' | 'ley' | 'album' | 'codex' | 'library' | 'stars'
export type SettingsTab = 'general' | 'visuals' | 'play' | 'controls' | 'save' | 'stats' | 'about' | 'speedrun'
export type Modal = null
  | { kind: 'ley-layout'; onApply: (layout: import('../core/ley/ley').LeyState) => void }
  | { kind: 'save-folder'; name: string; onSave: (folderId: string) => void } | { kind: 'weekly' } | { kind:'save-compatibility';raw:string;sourceSlot?:import('../core/save/slots').SaveSlotId } | { kind: 'save-recovery' } | { kind: 'settings'; tab?: SettingsTab } | { kind: 'speedrun' } | { kind: 'offline' } | { kind: 'confirm'; titleKey: string; bodyKey: string; params?: Record<string, string | number>; confirmKey: string; danger?: boolean; deleteDesignId?: string; deleteDesignIds?: string[]; prestige?: ResetLayer; onConfirm: () => void; suppress?: 'promptKindChange' } | { kind: 'share'; designId: string } | { kind: 'share-album'; albumId: string } | { kind: 'share-folder'; folderId: string } | { kind: 'import-design' } | { kind: 'ending' } | {kind:'world-ending'} | { kind: 'ink-entry' } | { kind: 'keys' }
  | { kind: 'saves' | 'release-notes' }

export interface Settings {
  locale: Locale
  followSteamLanguage?: boolean
  skin: Skin
  music: number
  sfx: number
  reduceMotion: boolean
  /** Page cursor theme; kept with device preferences rather than the game save. */
  cursorStyle: 'sigil' | 'system'
  uiScale: number
  /** Text size, independent of panel zoom and canvas coordinates. */
  fontScale: number
  numberFormat: NumberFormat
  geometrySound: boolean
  guide: boolean
  /** Ask before saving an edit that changes a design's type or purpose. */
  promptKindChange: boolean
  /** Warn when measured rendering or solving approaches the device's limits. */
  performanceWarnings: boolean
  preciseOfflineSettlement: boolean
  /** Passive drawing previews only; editor and authoritative production remain active. */
  sigilPreviews: boolean
  /** Illustrations in the Great Library, independent of passive page thumbnails. */
  wikiPreviews: boolean
  /** Interface layout: follow the device, or force desktop / phone. */
  layout: LayoutPref
  /** Rendering: follow the device, full effects, or power saving. */
  perf: PerfPref
  /** Levels bought per click on an upgrade (Shift / long press buys the maximum). */
  buyQty: BuyQty
  /** Target level in the upgrade purchase bar; kept as text while the player edits it. */
  buyLevel: string
  /** Snap blueprint node positions to the visible grid. */
  blueprintSnap: boolean
  /** Player's resource-strip priority; an empty list uses the automatic order. */
  resourceOrder: string[]
  /** Keep the resource strip folded across pages and reloads. */
  resourceBarCollapsed: boolean
  /** Independent widths and collapsed state for each desktop page. */
  panels: PanelPreferences
  /** Independent content sizes for reading areas; never a browser-page zoom. */
  readingZoom: ReadingZoom
}
export type BuyQty = 1 | 10 | 100 | 'max' | 'milestone' | 'target'
export type PerfPref = 'auto' | 'full' | 'saver'

export interface Toast {
  id: number
  tone: 'gold' | 'ley' | 'plain'
  titleKey: string
  bodyKey?: string
  params?: Record<string, string | number>
  action?: { labelKey: string; run: () => void }
  ttl: number
}

export const FONT_SCALES: readonly number[] = [1, 1.15, 1.3, 1.5]
const normalizeFontScale = (v: unknown): number => typeof v === 'number' && FONT_SCALES.includes(v) ? v : 1
/** At most this many notifications are on screen at once; the oldest yields. */
export const MAX_TOASTS = 3
/** Phones keep the stack short so the canvas stays in view. */
export const MAX_TOASTS_PHONE = 2
const defaults: Settings = { locale: 'zh-CN', skin: 'default', music: 0.55, sfx: 0.7, reduceMotion: false, cursorStyle: 'sigil', uiScale: 1, fontScale: 1, numberFormat: 'scientific', geometrySound: true, guide: true, promptKindChange: true, performanceWarnings: true, preciseOfflineSettlement: false, sigilPreviews: true, wikiPreviews: true, layout: 'auto', perf: 'auto', buyQty: 1, buyLevel: '10', blueprintSnap: false, resourceOrder: [], resourceBarCollapsed: false, panels: {}, readingZoom: {} }
let languageRequest = 0

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return { ...defaults, ...parsed, skin: normalizeSkin(parsed.skin), locale: initialLocale(parsed),
        followSteamLanguage: desktop && followsSteamLanguage(parsed),
        cursorStyle: parsed.cursorStyle === 'system' ? 'system' : 'sigil', fontScale: normalizeFontScale(parsed.fontScale), wikiPreviews: parsed.wikiPreviews !== false, resourceBarCollapsed: parsed.resourceBarCollapsed === true, panels: normalizePanels(parsed.panels), readingZoom: normalizeReadingZoom(parsed.readingZoom) }
    }
  } catch { /* defaults */ }
  const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  return { ...defaults, locale: initialLocale(), followSteamLanguage: desktop && followsSteamLanguage(), reduceMotion: prefersReduced }
}

interface UIState {
  /** Retain the chosen sky across views, and reset it when another save is loaded. */
  starSky?: StarSky
  starFocus?: string
  view: View
  prevView: View
  modal: Modal
  inkTransition: boolean
  performanceWarning: PerformanceSample | null
  settings: Settings
  toasts: Toast[]
  /** Design opened in the studio (undefined = new design). */
  studioDesign?: string
  /** Navigation resumes the working canvas; explicit new/edit requests choose a canvas. */
  studioResume: boolean
  studioNonce: number
  /** Remount view-local selections and history when another game is loaded. */
  gameNonce: number
  codexFocus?: string
  /** Tutorial navigation reveals the card without opening a phone drawer. */
  codexFocusPassive?: boolean
  libraryQuery: LibraryQuery
  setLibraryQuery(p: Partial<LibraryQuery>): void
  setView(v: View): void
  openStudio(designId?: string): void
  resumeStudio(): void
  setModal(m: Modal): void
  setSettings(p: Partial<Settings>): void
  toast(t: Omit<Toast, 'id' | 'ttl'> & { ttl?: number }): void
  dismiss(id: number): void
  focusCodex(id?: string): void
}

let toastSeq = 1
const withPreparedGame = (apply:()=>void):void => {
  if(useUI.getState().view==='title'&&!canPlaySave())return
  if(useUI.getState().view==='title'&&needsPreparedGame()){const preparing=enterPreparedGame();apply();void preparing.then(ok=>{if(!ok&&!getEntryProgress())useUI.setState({view:'title'})})}
  else apply()
}

export const useUI = create<UIState>((set, get) => ({
  view: 'title',
  prevView: 'blueprint',
  modal: null,
  inkTransition: false,
  performanceWarning: null,
  settings: loadSettings(),
  toasts: [],
  studioNonce: 0,
  gameNonce: 0,
  studioResume: true,
  libraryQuery: defaultLibraryQuery(),
  setLibraryQuery: p => set(s => ({ libraryQuery: { ...s.libraryQuery, ...p } })),
  setView: v => {if(isWeeklyWorkshop()&&v!=='studio'&&v!=='library')return;const apply=()=>set(s=>({view:v,prevView:s.view===v?s.prevView:s.view}));if(v==='title')apply();else withPreparedGame(apply)},
  openStudio: designId => withPreparedGame(()=>{ if (designId) guideFact('edit'); set(s => ({ view: 'studio', prevView: s.view === 'studio' ? s.prevView : s.view, studioDesign: designId, studioResume: false, studioNonce: s.studioNonce + 1 })) }),
  resumeStudio: () => withPreparedGame(()=>set(s => ({ view: 'studio', prevView: s.view === 'studio' ? s.prevView : s.view, studioDesign: game.state.studioDraft?.designId, studioResume: true, studioNonce: s.studioNonce + 1 }))),
  setModal: m => set({ modal: m }),
  setSettings: p => {
    if (p.locale !== undefined) languageRequest++
    const settings = { ...get().settings, ...p, locale: normalizeLocale(p.locale ?? get().settings.locale), fontScale: normalizeFontScale(p.fontScale ?? get().settings.fontScale), panels: normalizePanels(p.panels ?? get().settings.panels), readingZoom: normalizeReadingZoom(p.readingZoom ?? get().settings.readingZoom) }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) }
    catch (error) {
      if (!(error instanceof DOMException) || !['QuotaExceededError', 'SecurityError'].includes(error.name)) throw error
      get().toast({ tone: 'plain', titleKey: 'settings.deviceWriteFailed' })
    }
    if (settings.skin !== get().settings.skin) applySkin(settings.skin)
    setLocale(settings.locale)
    if (p.locale !== undefined) desktop?.setLocale?.(settings.locale)
    set({ settings })
  },
  toast: t => {
    const id = toastSeq++
    const max = isMobile() ? MAX_TOASTS_PHONE : MAX_TOASTS
    set(s => ({ toasts: [...s.toasts.slice(-(max - 1)), { ttl: 5200, ...t, id }] }))
    const ttl = t.ttl ?? 5200
    if (ttl > 0) window.setTimeout(() => get().dismiss(id), ttl)
  },
  dismiss: id => set(s => ({ toasts: s.toasts.filter(x => x.id !== id) })),
  focusCodex: id => withPreparedGame(()=>set(s => ({ view: isWeeklyWorkshop() || id?.startsWith('wiki:') ? 'library' : 'codex', prevView: s.view, codexFocus: id?.startsWith('wiki:') ? undefined : id, codexFocusPassive: false }))),
}))

/** Re-render on every game `change` event (purchases, research, blueprint edits). */
export function useGameChange(always = false): number {
  const [n, bump] = useReducer((x: number) => x + 1, 0)
  const active = useDisplayActive() || always
  const previous = useRef(active)
  useEffect(() => {
    const resumed = active && !previous.current
    previous.current = active
    if (!active) return
    // A hidden panel may have missed changes; invalidate its derived memo state.
    if (resumed) bump()
    let off = game.bus.on('change', bump)
    const offReplace = onGameReplaced(() => { off(); off = game.bus.on('change', bump); bump() })
    return () => { off(); offReplace() }
  }, [active])
  return n
}

/** Refresh the manager and title when slot selection or metadata changes. */
export function useSaveSlotsChange(): void {
  const [, bump] = useReducer((x: number) => x + 1, 0)
  useEffect(() => onSaveSlotsChanged(bump), [])
}

/** Re-render at a fixed rate while mounted (for live numbers). */
export function useTicker(hz = 8): number {
  const [n, bump] = useReducer((x: number) => x + 1, 0)
  const active = useDisplayActive()
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(bump, 1000 / hz)
    return () => window.clearInterval(id)
  }, [hz, active])
  return n
}

const syncSpeedrunPause = (s: UIState) => setSpeedrunPaused(s.view === 'title' || ['settings', 'speedrun'].includes(s.modal?.kind ?? ''))
syncSpeedrunPause(useUI.getState())
useUI.subscribe((s, prev) => {
  if(s.view!==prev.view)setTitleActive(s.view==='title')
  if (s.view !== prev.view || s.modal?.kind !== prev.modal?.kind) syncSpeedrunPause(s)
})

setLocale(useUI.getState().settings.locale)

export async function changeLanguage(locale: Locale, followSteamLanguage = false): Promise<void> {
  const request = ++languageRequest
  await loadExtendedCatalog(locale)
  if (request === languageRequest) useUI.getState().setSettings({ locale, followSteamLanguage: desktop && followSteamLanguage })
}
setNumberFormat(useUI.getState().settings.numberFormat)
useUI.subscribe(s => setNumberFormat(s.settings.numberFormat))
export const numberFormat = () => useUI.getState().settings.numberFormat
setPreciseOfflineSettlement(useUI.getState().settings.preciseOfflineSettlement === true)
useUI.subscribe((s, prev) => {
  if (s.settings.preciseOfflineSettlement !== prev.settings.preciseOfflineSettlement)
    setPreciseOfflineSettlement(s.settings.preciseOfflineSettlement === true)
})

onGameReplaced(() => {
  clearGuideFacts()
  useUI.setState(s => ({
    // The title settings are already interactive while the first save is opening.
    view: 'title', prevView: 'blueprint', modal: s.gameNonce === 0 && s.view === 'title' && s.modal?.kind === 'settings' ? s.modal : null,
    inkTransition: false, toasts: [],
    studioDesign: undefined, studioResume: true, studioNonce: s.studioNonce + 1, starSky: undefined,starFocus:undefined,
    gameNonce: s.gameNonce + 1, codexFocus: undefined, codexFocusPassive: false, libraryQuery: defaultLibraryQuery(),
  }))
})

const syncPreviews = (settings: Settings) => {
  setSigilPreviews(settings.sigilPreviews !== false)
  setWikiPreviews(settings.wikiPreviews !== false)
}
syncPreviews(useUI.getState().settings)
useUI.subscribe(s => syncPreviews(s.settings))
