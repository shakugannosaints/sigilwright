import { R } from '../registry'

/** The same public catalogue feeds cards and counters; secret entries appear after discovery. */
export const visibleNamed = (found: Record<string, number>) => R.named.all().filter(n => !n.hidden || Boolean(found[n.id]))
