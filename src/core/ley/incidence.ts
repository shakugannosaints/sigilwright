/** Complete incidence structures use actual participant and physical-track sets. */
export interface LeyPattern { pointCount: number; memberships: readonly (readonly number[])[] }
export interface LeyWitness { points: number[]; tracks: number[] }
interface Graph { pointCount: number; links: Set<number>[] }
const graph = (pattern: LeyPattern): Graph => {
  const { pointCount, memberships } = pattern
  const links = Array.from({ length: pointCount + memberships.length }, () => new Set<number>())
  memberships.forEach((members, line) => members.forEach(point => {
    links[point].add(pointCount + line); links[pointCount + line].add(point)
  }))
  return { pointCount, links }
}
const caches = new WeakMap<LeyPattern, Map<string, LeyWitness[]>>()

/** Exact induced bipartite matching within each witness. Additional arrays and
 * tracks can participate in further witnesses. Cached by incidence, not growth. */
export function leyWitnesses(pattern: LeyPattern, pointCount: number, memberships: number[][]): LeyWitness[] {
  let cache = caches.get(pattern)
  if (!cache) { cache = new Map(); caches.set(pattern, cache) }
  const key = JSON.stringify([pointCount, memberships]), known = cache.get(key)
  if (known) return known
  const source = graph(pattern), target = graph({ pointCount, memberships })
  const p = source.links, t = target.links, pn = source.pointCount, tn = target.pointCount
  if (pn > tn || p.length - pn > t.length - tn) return []
  const candidates = p.map((ns, i) => t.flatMap((ts, j) => (i < pn) === (j < tn) && ts.size >= ns.size ? [j] : []))
  const mapping = Array<number>(p.length).fill(-1), taken = new Set<number>(), unique = new Map<string, LeyWitness>()
  function search(left: number): void {
    if (!left) {
      const points = mapping.slice(0, pn).sort((a, b) => a - b), tracks = mapping.slice(pn).map(i => i - tn).sort((a, b) => a - b)
      unique.set(`${points.join(',')}/${tracks.join(',')}`, { points, tracks })
      return
    }
    let chosen = -1, choices: number[] | undefined
    for (let i = 0; i < p.length; i++) if (mapping[i] < 0) {
      const possible = candidates[i].filter(j => !taken.has(j) && mapping.every((mapped, k) => mapped < 0 ||
        (i < pn) === (k < pn) || p[i].has(k) === t[j].has(mapped)))
      if (!possible.length) return
      if (!choices || possible.length < choices.length || possible.length === choices.length && p[i].size > p[chosen].size) {
        chosen = i; choices = possible
      }
    }
    for (const j of choices!) {
      mapping[chosen] = j; taken.add(j); search(left - 1); mapping[chosen] = -1; taken.delete(j)
    }
  }
  search(p.length)
  const proofs = [...unique.values()]
  if (cache.size >= 64) cache.delete(cache.keys().next().value!)
  cache.set(key, proofs)
  return proofs
}
