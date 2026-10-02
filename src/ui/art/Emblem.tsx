import { Icon } from '../kit/Icon'
import studio from './emblems/studio.webp'
import blueprint from './emblems/blueprint.webp'
import ley from './emblems/ley.webp'
import stars from './emblems/stars.webp'
import codex from './emblems/codex.webp'
import album from './emblems/album.webp'
import clock from './emblems/familiar-clock.webp'
import book from './emblems/familiar-book.webp'
import craft from './emblems/familiar-craft.webp'

export const SYSTEM_EMBLEMS = { studio, blueprint, ley, stars, codex, album }
export type SystemEmblemName = keyof typeof SYSTEM_EMBLEMS
/** Engravings have a deliberate small-size variant: the original precise icon. */
export function SystemEmblem({ name, size = 64 }: { name: SystemEmblemName; size?: number }) {
  return size < 32 ? <Icon name={name} size={size} /> : <img className="art-emblem" src={SYSTEM_EMBLEMS[name]} width={size} height={size} alt="" aria-hidden draggable={false} />
}
export function FamiliarEmblem({ kind, size = 18 }: { kind: 'clock' | 'book' | 'craft'; size?: number }) {
  if (size < 24) return <svg className="art-emblem" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {kind === 'clock' ? <><circle cx={12} cy={9} r={6} /><path d="M12 5v4l3 2M12 15v5m-3 1h6M10 1h4" /></>
      : kind === 'book' ? <path d="M3 5q5-1 9 2 4-3 9-2v14q-5-1-9 2-4-3-9-2ZM12 7v14" />
      : <><path d="m4 3 7 2-2 6-7-2ZM9 9l11 12M20 3l-3 7-3 2-9 9M17 10l4 6" /><circle cx={14} cy={12} r={1.5} /></>}
  </svg>
  return <img className="art-emblem" src={{ clock, book, craft }[kind]} width={size} height={size} alt="" aria-hidden draggable={false} />
}

/** Non-interactive progress marks. Ticks encode the real ward tier (1–6). */
export function ProgressStamp({ tier, kind = 'ward', size = 24 }: { tier?: number; kind?: 'ward' | 'collection' | 'event'; size?: number }) {
  return <svg className="art-stamp" width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.25} aria-hidden>
    <path d="M5 3h22l2 2v22l-2 2H5l-2-2V5Z" />
    {kind === 'ward' ? <>{Array.from({ length: Math.max(0, Math.min(6, tier ?? 1)) }, (_, i) => <path key={i} d={`M${7 + i * 3.6} 24v-4`} />)}<circle cx={16} cy={12} r={6} /></>
      : kind === 'collection' ? <path d="M9 16l5 5 10-11M9 25h14" /> : <path d="M8 23L23 8M8 8h6M8 8v6M18 24h6v-6" />}
  </svg>
}
