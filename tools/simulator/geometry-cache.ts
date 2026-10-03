import type { Features } from '../../src/core/sigil/types'

type Interstice = { sides: number; vertices: { x: number; y: number }[]; center: { x: number; y: number }; r: number; lines: string[] }
const cache = new Map<string, Interstice[]>()
/** Core detection depends on active geometry, relation tolerance, precision and allowed sides.
 * Economic changes and method coefficients only affect the later settlement, not this scan. */
export function memoizedInterstices(f: Features, sides: number[], original: (f: Features, sides: number[]) => Interstice[]) {
  const key = JSON.stringify([f.tol, f.ctx?.precision, sides, f.active.map(s => f.src.get(s.id))])
  let value = cache.get(key)
  if (!value) {
    value = original(f, sides); cache.set(key, value)
    if (cache.size > 512) cache.delete(cache.keys().next().value!)
  }
  // The core rule sorts its result; a cache hit must retain the original scan order.
  return [...value]
}

export function clearGeometryCache() { cache.clear() }
