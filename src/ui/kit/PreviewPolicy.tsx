import { t } from '../../i18n'
import { useSyncExternalStore } from 'react'

// Renderers are also imported by runtime/export code. Keep this policy independent
// of the UI store so runtime -> renderer -> settings never creates a module cycle.
let enabled=true
const listeners=new Set<()=>void>()
export function setSigilPreviews(value:boolean) {
  if(enabled===value)return
  enabled=value;for(const fn of listeners)fn()
}
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}}
const snapshot=()=>enabled

/** Subscribe before mounting any renderer: disabled previews must do no geometry work. */
export const useSigilPreviews = () => useSyncExternalStore(subscribe,snapshot,snapshot)
export function PreviewPlaceholder({size=64,className}: {size?:number;className?:string}) {
  return <svg className={className} data-sigil-preview="disabled" role="img" aria-label={t('preview.disabled')} width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{flexShrink:0}}>
    <text x={size/2} y={size/2} textAnchor="middle" dominantBaseline="central" fill="var(--text-dim)" fontSize={size<64?16:12}>{size<64?'◇':t('preview.disabled')}</text>
  </svg>
}
