import { R } from '../registry'
import type { NamedProgress } from './defs'

/** The same public catalogue feeds cards and counters; secret entries appear after discovery. */
export const visibleNamed = (found: Record<string, number>) => R.named.all().filter(n => !n.hidden || Boolean(found[n.id]))

/** Shared by discovery, atlas riddles and preview hints. Never inspect sample or source tools. */
export function namedProgressReady(progress: NamedProgress, ward: number, hasResearch: (id: string) => boolean): boolean {
  return ward >= progress.tier && (progress.research ?? []).every(hasResearch)
}
