import type { Features } from '../../src/core/sigil/types'

type Interstice = { sides: number; vertices: { x: number; y: number }[]; center: { x: number; y: number }; r: number; lines: string[] }
const cache = new Map<string, {value:Interstice[];weight:number}>()
let cacheWeight=0
/** Core detection depends on active geometry, relation tolerance, precision and allowed sides.
 * Economic changes and method coefficients only affect the later settlement, not this scan. */
export function memoizedInterstices(f: Features, sides: number[], original: (f: Features, sides: number[]) => Interstice[]) {
  // Source parameters alone do not cover hand-edited Features or resolved
  // nested geometry. Use the same actual facts as the player's evaluator.
  const straight = f.active.filter(s => !s.geom.arc && !s.geom.curve)
  const ids = new Set(straight.filter(s => s.geom.curves.some(c => c.t !== 'circle')).map(s => s.id))
  const key = JSON.stringify([f.tol, f.ctx?.precision, sides,
    straight.flatMap(s => s.geom.curves.filter(c => c.t !== 'circle').map(c => [s.id, c])),
    f.points.filter(p => p.ids.some(id => ids.has(id))).map(p => p.p),
    straight.filter(s => ids.has(s.id)).map(s => s.geom.vertices),
    f.active.filter(s => s.family === 'polygon' && s.geom.center).map(s => [s.geom.sides, s.geom.center, s.geom.radius])])
  let entry = cache.get(key)
  if (!entry) {
    const value=original(f,sides)
    entry={value,weight:key.length*2+value.reduce((n,p)=>n+80+p.vertices.length*16+p.lines.reduce((s,id)=>s+id.length*2,0),0)}
    cache.set(key,entry);cacheWeight+=entry.weight
    while(cache.size>1 && (cache.size>4096 || cacheWeight>128_000_000)){
      const first=cache.keys().next().value!;cacheWeight-=cache.get(first)!.weight;cache.delete(first)
    }
  } else {
    // Keep frequently used production geometry when one-off trial variants arrive.
    cache.delete(key);cache.set(key,entry)
  }
  // Rules sort the list and expose vectors in highlights. Keep both scan order
  // and geometric facts private to the cache.
  return entry.value.map(p => ({ ...p, center: { ...p.center },
    vertices: p.vertices.map(v => ({ ...v })), lines: [...p.lines] }))
}

export function clearGeometryCache() { cache.clear();cacheWeight=0 }
