import english from './releases.en.json'
import { getLocale, localizeText } from '../../i18n'

// Release-only prose lives alongside its UI so solver Workers do not ship it.
// Shared labels and the remaining historical text use the common dictionary.
const catalog: Record<string, string> = english
export function localizeReleaseText(source: string): string {
  return getLocale() === 'en-US' ? catalog[source] ?? localizeText(source) : localizeText(source)
}
