import zh from './zh-CN.json'

const dict: Record<string, string> = zh as Record<string, string>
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
  let s = (variant && dict[`${key}.${variant}`]) || dict[key]
  if (s === undefined) {
    if (import.meta.env?.DEV && !missing.has(key)) { missing.add(key); console.warn(`[i18n] missing key ${key}`) }
    s = key
  }
  if (!params) return s
  return s.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const v = params[k]
    if (v === undefined) return `{${k}}`
    return typeof v === 'string' && dict[v] !== undefined ? dict[v] : String(v)
  })
}

export const hasKey = (key: string) => key in dict
export const allKeys = () => Object.keys(dict)
