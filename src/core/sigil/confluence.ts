import { coreGeometryKey } from '../geometry/facts'
import { secondaryOf, elementResearch } from '../elements'
import { dist } from '../math/vec'
import { fusionOf, type AnalyzeContext, type CircleF, type Core, type ElementId, type Features, type RuleHit } from './types'

type Pair = { x: Core; y: Core; e: ElementId; v: number; key: string; lens: Lens; mask?: bigint }
type Lens = { a: CircleF; b: CircleF; A: Core[]; B: Core[]; key: string; best?: Pair; options?: Pair[] }
const compare = (a: Pair, b: Pair) => a.v === b.v ? a.key < b.key ? -1 : a.key > b.key ? 1 : 0 : a.v > b.v ? -1 : 1
const MAX_CACHED_PAIRS = 8192
const SEARCH_WORK = 65536

/** Reassign shared sources to favour more completed lenses before extra yield.
 * Independent source components are solved separately. Dense/exhausted searches
 * retain their best legal allocation; a work limit must never erase production. */
export function planarConfluences(f: Features, ctx: AnalyzeContext, values: Map<string, number>, coefficient: number,
  circles: [CircleF, CircleF][]): RuleHit[] {
  const keys = new Map(f.cores.map(k => [k, coreGeometryKey(k)]))
  const circleKey = (c: CircleF) => JSON.stringify([c.c.x, c.c.y, c.r])
  const contains = (c: CircleF, p: { x: number; y: number }) => dist(c.c, p) <= c.r + f.tol
  const side = (a: CircleF, b: CircleF) => f.cores.filter(k => (values.get(k.id) ?? 0) > 0
    && k.vertices.every(v => contains(a, v)) && !contains(b, k.center)).sort((x, y) => keys.get(x)! < keys.get(y)! ? -1 : keys.get(x)! > keys.get(y)! ? 1 : 0)
  const product = (a: ElementId, b: ElementId) => {
    const original = fusionOf(a, b)
    if (original) return original
    const extra = secondaryOf(a, b), research = extra && elementResearch(extra)
    return extra && research && ctx.tune('elements.'+extra,0)>0 ? extra : undefined
  }
  const lenses: Lens[] = circles.flatMap(([first, second]) => {
    const [a, b] = circleKey(first) < circleKey(second) ? [first, second] : [second, first]
    const A = side(a, b), B = side(b, a)
    const ae = new Set(A.map(k => k.element)), be = new Set(B.map(k => k.element))
    const left = A.filter(k => [...be].some(e => product(k.element, e)))
    const right = B.filter(k => [...ae].some(e => product(k.element, e)))
    return left.length && right.length ? [{ a, b, A: left, B: right, key: JSON.stringify([circleKey(a), circleKey(b)]) }] : []
  }).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  const pair = (l: Lens, x: Core, y: Core, minimum = 0): Pair | undefined => {
    const e = product(x.element, y.element)
    if (!e || x.id === y.id) return
    const v = coefficient * Math.sqrt(values.get(x.id)! * values.get(y.id)!)
      * (ctx.paintFusionGain?.([x.id, y.id], [l.a.id, l.b.id], e) ?? 1)
    return v > 0 && v >= minimum ? { x, y, e, v, key: JSON.stringify([[keys.get(x), keys.get(y)].sort(), l.key]), lens: l } : undefined
  }
  const bestPair = (l: Lens, used: Set<string>) => {
    if (l.options) return l.options.find(p => !used.has(p.x.id) && !used.has(p.y.id))
    let best: Pair | undefined
    for (const x of l.A) if (!used.has(x.id)) for (const y of l.B) if (!used.has(y.id)) {
      const p = pair(l, x, y, best?.v)
      if (p && (!best || compare(p, best) < 0)) best = p
    }
    return best
  }
  const canonical = (pairs: Pair[]) => [...pairs].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  const yieldOf = (pairs: Pair[]) => canonical(pairs).reduce((n, p) => n + p.v, 0)
  const better = (a: Pair[], b: Pair[]) => {
    if (a.length !== b.length) return a.length > b.length
    const av = yieldOf(a), bv = yieldOf(b)
    return av > bv || av === bv && JSON.stringify(canonical(a).map(p => p.key)) < JSON.stringify(canonical(b).map(p => p.key))
  }
  const greedy = (group: Lens[], constrained: boolean) => {
    const used = new Set<string>(), result: Pair[] = []
    const pending = group.map(lens => ({ lens, best: lens.best }))
    while (pending.length) {
      let chosen = -1
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i]
        if (item.best && (used.has(item.best.x.id) || used.has(item.best.y.id))) item.best = bestPair(item.lens, used)
        if (!item.best) continue
        const previous = pending[chosen]
        const size = (l: Lens) => l.options?.length ?? l.A.length * l.B.length
        if (!previous || constrained && size(item.lens) < size(previous.lens)
          || (!constrained || size(item.lens) === size(previous.lens)) && compare(item.best, previous.best!) < 0) chosen = i
      }
      if (chosen < 0) break
      const p = pending.splice(chosen, 1)[0].best!
      result.push(p); used.add(p.x.id); used.add(p.y.id)
    }
    return result
  }

  // Only lenses sharing an eligible source can constrain each other. In
  // particular, adding unrelated geometry does not spend another group's search.
  const parent = lenses.map((_, i) => i), owners = new Map<string, number>()
  const root = (i: number): number => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] }
    return i
  }
  lenses.forEach((l, i) => {
    for (const k of [...l.A, ...l.B]) {
      const other = owners.get(k.id)
      if (other !== undefined) parent[root(i)] = root(other)
      else owners.set(k.id, i)
    }
  })
  const components = new Map<number, Lens[]>()
  lenses.forEach((l, i) => {
    const group = components.get(root(i)) ?? []
    group.push(l); components.set(root(i), group)
  })
  const selected: Pair[] = []
  for (const component of components.values()) {
    let cached = 0, complete = true
    for (const l of component) {
      l.options = []
      for (const x of l.A) for (const y of l.B) {
        const p = pair(l, x, y, complete ? 0 : l.best?.v)
        if (!p) continue
        if (!l.best || compare(p, l.best) < 0) l.best = p
        if (complete && ++cached <= MAX_CACHED_PAIRS) l.options.push(p)
        else complete = false
      }
      l.options.sort(compare)
    }
    // Do not let the candidate cache truncate the set used by a fallback.
    if (!complete) for (const l of component) l.options = undefined
    const active = component.filter(l => l.best)
    let best = greedy(active, false)
    const constrained = greedy(active, true)
    if (better(constrained, best)) best = constrained
    if (complete && active.length > 1 && active.length <= 64) {
      const ordered = [...active].sort((a, b) => a.options!.length - b.options!.length || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      const indices = new Map<string, bigint>()
      for (const l of ordered) for (const p of l.options!) {
        for (const k of [p.x, p.y]) if (!indices.has(k.id)) indices.set(k.id, 1n << BigInt(indices.size))
        p.mask = indices.get(p.x.id)! | indices.get(p.y.id)!
      }
      // Establish the count in geometric order before optimizing yield, so a
      // large income or paint multiplier cannot use up the count search first.
      const geometric = ordered.map(l => canonical(l.options!)), countMemo = ordered.map(() => new Set<bigint>())
      let countBest: Pair[] = [], countMask = 0n, countWork = 0
      for (const options of geometric) {
        const p = options.find(p => !(countMask & p.mask!))
        if (p) { countBest.push(p); countMask |= p.mask! }
      }
      const countChosen: Pair[] = []
      const completeCount = (i: number, used: bigint) => {
        if (++countWork > SEARCH_WORK || countChosen.length + ordered.length - i <= countBest.length) return
        if (i === ordered.length) { countBest = [...countChosen]; return }
        if (countMemo[i].has(used)) return
        countMemo[i].add(used)
        for (const p of geometric[i]) {
          if (++countWork > SEARCH_WORK || countBest.length === ordered.length) return
          if (used & p.mask!) continue
          countChosen.push(p); completeCount(i + 1, used | p.mask!); countChosen.pop()
        }
        completeCount(i + 1, used)
      }
      completeCount(0, 0n)
      if (better(countBest, best)) best = countBest
      const suffix = new Array<number>(ordered.length + 1).fill(0)
      for (let i = ordered.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + ordered[i].options![0].v
      const memo = ordered.map(() => new Map<bigint, number>()), chosen: Pair[] = []
      let work = 0, bestYield = yieldOf(best)
      const visit = (i: number, used: bigint, value: number) => {
        if (++work > SEARCH_WORK || chosen.length + ordered.length - i < best.length) return
        const upper = value + suffix[i]
        if (chosen.length + ordered.length - i === best.length && upper + Math.abs(upper) * 1e-12 < bestYield) return
        if (i === ordered.length) {
          if (better(chosen, best)) { best = [...chosen]; bestYield = yieldOf(best) }
          return
        }
        const seen = memo[i].get(used)
        if (seen !== undefined && seen > value) return
        memo[i].set(used, value)
        for (const p of ordered[i].options!) {
          if (++work > SEARCH_WORK) return
          if (used & p.mask!) continue
          chosen.push(p); visit(i + 1, used | p.mask!, value + p.v); chosen.pop()
        }
        visit(i + 1, used, value)
      }
      visit(0, 0n, 0)
    }
    selected.push(...best)
    for (const l of component) l.options = undefined
  }
  return selected.sort(compare).map(p => {
    const lens = p.lens
    return { produce: { [p.e]: p.v }, value: p.v, sourceIds: [p.x.id, p.y.id], domainIds: [lens.a.id, lens.b.id],
      ...(elementResearch(p.e)?{incomeSources:[p.x.element,p.y.element]}:{}),
      highlight: [...p.x.shapeIds, ...p.y.shapeIds, lens.a.id, lens.b.id] }
  })
}
