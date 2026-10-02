import { dist, type V2 } from '../../src/core/math/vec'

/** Exact spatial index for the core's ordered, moving-centroid clustering.
 * Always chooses the lowest original cluster index, preserving out.find semantics.
 */
export function clusterPointsFast<T>(items: { p: V2; tag: T }[], tol: number): { p: V2; tags: T[] }[] {
  const out: { p: V2; tags: T[]; n: number }[] = []
  const buckets = new Map<string, Set<number>>()
  const cell = (p: V2) => [Math.floor(p.x / tol), Math.floor(p.y / tol)]
  const key = (x: number, y: number) => `${x},${y}`
  const add = (k: string, i: number) => { const b = buckets.get(k) ?? new Set<number>(); b.add(i); buckets.set(k, b) }
  for (const it of items) {
    let index = -1
    const [x, y] = cell(it.p)
    if (!(tol > 0) || !Number.isFinite(tol) || !Number.isSafeInteger(x) || !Number.isSafeInteger(y)) index = out.findIndex(c => dist(c.p, it.p) <= tol)
    else for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const i of buckets.get(key(x + dx, y + dy)) ?? []) if ((index < 0 || i < index) && dist(out[i].p, it.p) <= tol) index = i
    let hit = out[index]
    if (!hit) {
      index = out.length; hit = { p: { ...it.p }, tags: [], n: 0 }; out.push(hit)
      add(key(x, y), index)
    } else {
      const old = cell(hit.p)
      hit.p = { x: (hit.p.x * hit.n + it.p.x) / (hit.n + 1), y: (hit.p.y * hit.n + it.p.y) / (hit.n + 1) }
      const next = cell(hit.p)
      if (old[0] !== next[0] || old[1] !== next[1]) { buckets.get(key(old[0], old[1]))?.delete(index); add(key(next[0], next[1]), index) }
    }
    hit.n++; hit.tags.push(it.tag)
  }
  return out.map(({ p, tags }) => ({ p, tags }))
}
