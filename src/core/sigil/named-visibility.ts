import { R } from '../registry'
import type { NamedProgress } from './defs'

/** The same public catalogue feeds cards and counters; secret entries appear after discovery. */
export const visibleNamed = (found: Record<string, number>) => R.named.all().filter(n => !n.hidden || Boolean(found[n.id]))

/** Formal collection and tool hints share explicit native-tool eligibility. */
export function namedProgressReady(progress: NamedProgress, isPrimitiveUnlocked: (id: string) => boolean): boolean {
  return progress.primitives.every(isPrimitiveUnlocked)
}
