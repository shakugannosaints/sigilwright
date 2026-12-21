import type { Locale } from './locales'

interface ExtendedCatalog {
  messages: Record<string, string>
  releases: Record<string, string>
}

const catalogs: Partial<Record<Locale, ExtendedCatalog>> = {}

export const getExtendedCatalog = (locale: Locale) => catalogs[locale]

export async function loadExtendedCatalog(locale: Locale): Promise<void> {
  if (catalogs[locale]) return
  switch (locale) {
    case 'ja-JP': {
      const [messages, releases] = await Promise.all([import('./ja-JP.json'), import('../ui/title/releases.ja.json')])
      catalogs[locale] = { messages: messages.default, releases: releases.default }
      break
    }
    case 'ru-RU': {
      const [messages, releases] = await Promise.all([import('./ru-RU.json'), import('../ui/title/releases.ru.json')])
      catalogs[locale] = { messages: messages.default, releases: releases.default }
      break
    }
  }
}
