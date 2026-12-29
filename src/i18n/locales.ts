export const languages = {
  'zh-CN': { name: '简体中文', loadError: '无法加载所选语言。请重试。' },
  'en-US': { name: 'English', loadError: 'Could not load the selected language. Try again.' },
  'ja-JP': { name: '日本語', loadError: '選択した言語を読み込めませんでした。もう一度お試しください。' },
  'ru-RU': { name: 'Русский', loadError: 'Не удалось загрузить выбранный язык. Попробуйте ещё раз.' },
} as const

export type Locale = keyof typeof languages

const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(languages, value)

export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : 'zh-CN'
}

interface LanguageSettings {
  locale?: unknown
  followSteamLanguage?: unknown
}

export function followsSteamLanguage(settings: LanguageSettings = {}): boolean {
  return settings.followSteamLanguage === true || !isLocale(settings.locale)
}

export function initialLocale(settings: LanguageSettings = {}): Locale {
  const steam = typeof window === 'undefined' ? undefined : window.sigilwrightDesktop?.steamLocale
  if (isLocale(steam) && followsSteamLanguage(settings)) return steam
  const stored = settings.locale
  if (stored != null) return normalizeLocale(stored)
  const language = typeof navigator === 'undefined' ? undefined : navigator.language?.split('-')[0].toLowerCase()
  return language === 'ja' ? 'ja-JP' : language === 'ru' ? 'ru-RU' : 'zh-CN'
}
