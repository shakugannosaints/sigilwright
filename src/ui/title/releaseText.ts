import english from './releases.en.json'
import { getLocale, localizeText } from '../../i18n'
import { getExtendedCatalog } from '../../i18n/extendedCatalogs'

// Release-only prose lives alongside its UI so solver Workers do not ship it.
// Shared labels and the remaining historical text use the common dictionary.
const catalog: Record<string, string> = english
export function localizeReleaseText(source: string): string {
  const locale = getLocale()
  if (locale === 'zh-CN') return localizeText(source)
  if (locale === 'en-US') return catalog[source] ?? localizeText(source)
  const rendered = getExtendedCatalog(locale)?.releases[source] ?? localizeText(source)
  return rendered === source ? catalog[source] ?? rendered : rendered
}
