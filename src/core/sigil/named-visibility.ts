import { R } from '../registry'
import type { NamedSigilDef } from './defs'

/** The same public catalogue feeds cards and counters; secret entries appear after discovery. */
export const visibleNamed = (found: Record<string, number>) => R.named.all().filter(n => !n.hidden || Boolean(found[n.id]))

const tools = new WeakMap<NamedSigilDef, { sample: NamedSigilDef['sample']; prims: string[] }>()
/** Gate the riddle by its actual construction tools, independently of catalogue counts. */
export function namedToolsReady(n: NamedSigilDef, unlocked: (prim: string) => boolean): boolean {
  let cached = tools.get(n)
  if (!cached || cached.sample !== n.sample) {
    cached = { sample: n.sample, prims: [...new Set(n.sample?.().shapes.map(s => s.prim) ?? [])] }
    tools.set(n, cached)
  }
  return cached.prims.every(unlocked)
}
