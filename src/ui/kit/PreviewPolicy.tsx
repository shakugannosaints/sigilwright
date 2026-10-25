import { t } from '../../i18n'
import { useSyncExternalStore } from 'react'

// Renderers are also imported by runtime/export code. Keep this policy independent
// of the UI store so runtime -> renderer -> settings never creates a module cycle.
type Scope = 'sigil' | 'wiki'
const enabled: Record<Scope, boolean> = { sigil: true, wiki: true }
const listeners: Record<Scope, Set<() => void>> = { sigil: new Set(), wiki: new Set() }
function setPreviews(scope: Scope, value: boolean) {
  if (enabled[scope] === value) return
  enabled[scope] = value; for (const fn of listeners[scope]) fn()
}
const subscribe = (scope: Scope) => (fn: () => void) => { listeners[scope].add(fn); return () => { listeners[scope].delete(fn) } }
const subscribeSigil = subscribe('sigil'), subscribeWiki = subscribe('wiki')
const sigilSnapshot = () => enabled.sigil, wikiSnapshot = () => enabled.wiki
export const setSigilPreviews = (value: boolean) => setPreviews('sigil', value)
export const setWikiPreviews = (value: boolean) => setPreviews('wiki', value)

/** Subscribe before mounting any renderer: disabled previews must do no geometry work. */
export const useSigilPreviews = () => useSyncExternalStore(subscribeSigil, sigilSnapshot, sigilSnapshot)
export const useWikiPreviews = () => useSyncExternalStore(subscribeWiki, wikiSnapshot, wikiSnapshot)
export function PreviewPlaceholder({size=64,className}: {size?:number;className?:string}) {
  return <svg className={className} data-sigil-preview="disabled" role="img" aria-label={t('preview.disabled')} width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{flexShrink:0}}>
    <text x={size/2} y={size/2} textAnchor="middle" dominantBaseline="central" fill="var(--text-dim)" fontSize={size<64?16:12}>{size<64?'◇':t('preview.disabled')}</text>
  </svg>
}
