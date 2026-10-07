import english from './releases.en.json'
import { getLocale, localizeText } from '../../i18n'

// New announcement prose is maintained alongside its UI; historical text uses the common dictionary.
const catalog: Record<string, string> = english
export function localizeReleaseText(source: string): string {
  return getLocale() === 'en-US' ? catalog[source] ?? localizeText(source) : localizeText(source)
}
