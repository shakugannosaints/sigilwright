import type { Features } from '../../src/core/sigil/types'

type Interstice = { sides: number; vertices: { x: number; y: number }[]; center: { x: number; y: number }; r: number; lines: string[] }
const cache = new Map<string, {value:Interstice[];weight:number}>()
let cacheWeight=0
/** Core detection depends on active geometry, relation tolerance, precision and allowed sides.
 * Economic changes and method coefficients only affect the later settlement, not this scan. */
export function memoizedInterstices(f: Features, sides: number[], original: (f: Features, sides: number[]) => Interstice[]) {
  const key = JSON.stringify([f.tol, f.ctx?.precision, sides, f.active.map(s => f.src.get(s.id))])
  let entry = cache.get(key)
  if (!entry) {
    const value=original(f,sides)
    entry={value,weight:key.length*2+value.reduce((n,p)=>n+80+p.vertices.length*16+p.lines.reduce((s,id)=>s+id.length*2,0),0)}
    cache.set(key,entry);cacheWeight+=entry.weight
    while(cache.size>1 && (cache.size>2048 || cacheWeight>32_000_000)){
      const first=cache.keys().next().value!;cacheWeight-=cache.get(first)!.weight;cache.delete(first)
    }
  } else {
    // Keep frequently used production geometry when one-off trial variants arrive.
    cache.delete(key);cache.set(key,entry)
  }
  // The core rule sorts its result; a cache hit must retain the original scan order.
  return [...entry.value]
}

export function clearGeometryCache() { cache.clear();cacheWeight=0 }
