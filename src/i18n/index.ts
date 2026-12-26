import zh from './zh-CN.json'
import en from './en-US.json'
import { useSyncExternalStore } from 'react'
import { fmtDuration as baseDuration } from '../core/math/format'
import { getExtendedCatalog } from './extendedCatalogs'
import { initialLocale, normalizeLocale, type Locale } from './locales'

export { normalizeLocale, type Locale } from './locales'
const chinese: Record<string, string> = zh
const english: Record<string, string> = en
const dictionary = (value: Locale): Record<string, string> => value === 'zh-CN' ? chinese : value === 'en-US' ? english : getExtendedCatalog(value)?.messages ?? english
let locale: Locale = 'zh-CN'
if (typeof window !== 'undefined') {
  locale = initialLocale()
  try { locale = initialLocale(JSON.parse(localStorage.getItem('sigilwright.settings.v1') || '{}')?.locale) } catch { /* Storage is unavailable. */ }
}
const listeners = new Set<() => void>()
const subscribeLocale = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const getLocale = () => locale
/** Separator for player-facing lists of translated names. */
export const listSeparator = (): string => locale === 'zh-CN' || locale === 'ja-JP' ? '、' : ', '
/** Separate complete reward or condition clauses, rather than names within a list. */
export const clauseSeparator = (): string => locale === 'zh-CN' ? '；' : locale === 'ja-JP' ? '。' : '; '
/** Presentation only; keep the engine's duration rounding and timing unchanged. */
export const fmtDuration = (ms: number): string => {
  const value = baseDuration(ms)
  switch (locale) {
    case 'zh-CN': return value
    case 'ja-JP': return value.replaceAll(' 小时', '時間').replaceAll(' 分', '分').replaceAll(' 秒', '秒').replaceAll(' ', '')
    case 'ru-RU': return value.replaceAll('小时', 'ч').replaceAll('分', 'мин').replaceAll('秒', 'с')
    default: return value.replaceAll('小时', 'h').replaceAll('分', 'min').replaceAll('秒', 's')
  }
}
export function setLocale(value: Locale): void {
  const next = normalizeLocale(value)
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next
    document.title = dictionary(next)['game.title'] ?? english['game.title']
  }
  if (next === locale) return
  locale = next
  for (const listener of listeners) listener()
}
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, () => 'zh-CN')
}
const missing = new Set<string>()

export type TParams = Record<string, string | number>

/**
 * Input variant: on phones, `key.m` (touch wording: tap / long-press / bottom bar) replaces `key` when it exists.
 * Set by the device layer; the engine and tests always read the base text.
 */
let variant: string | null = null
export const setTextVariant = (v: string | null) => { variant = v }
/** Translate a key. Parameter values that are themselves keys are translated too. */
export function t(key: string, params?: TParams): string {
  const dict = dictionary(locale)
  const fallback = locale === 'ja-JP' || locale === 'ru-RU' ? english : chinese
  let s = (variant && dict[`${key}.${variant}`]) || dict[key] || (variant && fallback[`${key}.${variant}`]) || fallback[key]
  if (s === undefined) {
    if (import.meta.env?.DEV && !missing.has(key)) { missing.add(key); console.warn(`[i18n] missing key ${key}`) }
    s = key
  }
  if (!params) return s
  return s.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const v = params[k]
    if (v === undefined) return `{${k}}`
    return typeof v === 'string' && hasKey(v) ? t(v) : String(v)
  })
}

export const hasKey = (key: string) => Object.prototype.hasOwnProperty.call(chinese, key)
export const allKeys = () => Object.keys(chinese)

/** Static definitions and historical prose; player-authored names are never passed here. */
const sourceKeys = new Map(Object.entries(zh).map(([key, value]) => [value, key]))
export const localizeText = (source: string): string => {
  const key = sourceKeys.get(source)
  if (key) return t(key)
  // Generated stage-project metadata, never player-authored design labels.
  const work = /^作品(\d+) · 毕业试制$/.exec(source)
  if (work) return t('project.workPrototype', { n: work[1] })
  const tuning = /^串联调谐 (\d+)$/.exec(source)
  if (tuning) return t('project.circuitTuning', { n: tuning[1] })
  const efficiency = /^后续串联保留的倍率指数提高到 (\d+)%，已有的增幅链也会立即获得加成。重铸、升阶和归一后都保留这项加成。$/.exec(source)
  if (efficiency) return t('project.circuitTuning.desc', { n: efficiency[1] })
  return source
}
