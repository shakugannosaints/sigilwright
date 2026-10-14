import { R, defineRule } from '../../core/registry'
import { coreGeometryKey, corePolygonFacts, isPolygonIncircle } from '../../core/geometry/facts'
import { closedRegularPolygons, closedRegularPolygonsUncached } from '../../core/geometry/polygons'
import { dist, type V2 } from '../../core/math/vec'
import type { CircleF, Core, ElementId, Features, RuleHit } from '../../core/sigil/types'
import { fusionOf } from '../../core/sigil/types'
import { secondaryOf } from '../../core/elements'
import { BAL } from '../economy/balance'

// Chapter II rules. All are discovered by drawing and take part in analysis from ward tier II.
const TIER = 2

// ── Interstice: regular polygons enclosed by overlapping straight curves become derived cores ──

const DERIVED: Record<number, { element: ElementId; rule: string; base: number }> = {
  3: { element: 'fire', rule: 'core.tri', base: 0.1 },
  4: { element: 'earth', rule: 'core.square', base: 0.08 },
  6: { element: 'water', rule: 'core.hex', base: 0.06 },
}
/** Compatibility entry point; settlement selects eligible sizes separately. */
export function findInterstices(f: Features, sides: number[]) {
  return closedRegularPolygons({ active: f.active, tol: f.tol, precision: f.ctx?.precision }, sides)
}
export function findIntersticesUncached(f: Features, sides: number[]) {
  return closedRegularPolygonsUncached({ active: f.active, tol: f.tol, precision: f.ctx?.precision }, sides)
}

defineRule({
  id: 'core.interstice', phase: 'core', order: 10, tier: TIER, nameKey: 'rule.core.interstice', descKey: 'rule.core.interstice.desc',
  flavorKey: 'flavor.rule.core.interstice', icon: 'interstice', discovery: 'explore', hintKey: 'hint.rule.core.interstice',
  params: ctx => ({ v: ctx.tune('core.interstice.frac', BAL.rules.interstice.base) * 100 }),
  evaluate(f, ctx) {
    const sides = [3, 4, 6].filter(k => ctx.ruleState(DERIVED[k].rule) === 'mastered')
    if (sides.length === 0) return []
    const frac = ctx.tune('core.interstice.frac', BAL.rules.interstice.base)
    const found = findInterstices(f, sides).sort((a, b) => b.r - a.r)
    const seenPerElement: Record<string, number> = {}
    return found.map((g, n): RuleHit => {
      const d = DERIVED[g.sides]
      const i = seenPerElement[d.element] ?? 0
      seenPerElement[d.element] = i + 1
      const base = d.base * ctx.tune(`${d.rule}.base`, 1) * frac * 0.7 ** i
      const edges = g.vertices.map((v, q) => [v, g.vertices[(q + 1) % g.sides]] as [V2, V2])
      const core: Core = {
        id: `core:int:${n}`, kind: 'derived', rule: 'core.interstice', element: d.element, base, shapeIds: g.lines,
        center: g.center, vertices: g.vertices, edges, circumR: g.r, sides: g.sides,
      }
      return { newCore: core, highlight: g.lines, points: g.vertices, value: base }
    })
  },
})

// ── Chamber: a core alone inside a circle ──

const contains = (c: CircleF, p: V2, tol: number) => dist(p, c.c) <= c.r + tol
const strictlyInside = (c: CircleF, p: V2, tol: number) => dist(p, c.c) < c.r - tol

defineRule({
  id: 'st.chamber', phase: 'structure', order: 6, tier: TIER, nameKey: 'rule.st.chamber', descKey: 'rule.st.chamber.desc',
  flavorKey: 'flavor.rule.st.chamber', icon: 'chamber', discovery: 'explore', hintKey: 'hint.rule.st.chamber',
  params: ctx => ({ v: ctx.tune('st.chamber.mul', BAL.rules.chamber.base) }),
  evaluate(f, ctx) {
    const mul = ctx.tune('st.chamber.mul', BAL.rules.chamber.base)
    const hits: RuleHit[] = []
    const rooms = f.circles.filter(c => c.id !== 'ward')
    for (const core of f.cores) {
      const room = rooms.find(c =>
        core.vertices.every(v => contains(c, v, f.tol)) &&
        f.cores.every(o => o === core || !strictlyInside(c, o.center, f.tol)))
      if (room) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, room.id] })
    }
    return hits
  },
})

// ── Chain: a circle inscribed in one core and circumscribing another ──

defineRule({
  id: 'st.chain', phase: 'structure', order: 7, tier: TIER, nameKey: 'rule.st.chain', descKey: 'rule.st.chain.desc',
  flavorKey: 'flavor.rule.st.chain', icon: 'chain', discovery: 'explore', hintKey: 'hint.rule.st.chain',
  params: ctx => ({ v: ctx.tune('st.chain.mul', BAL.rules.chain.base) }),
  evaluate(f, ctx) {
    const mul = ctx.tune('st.chain.mul', BAL.rules.chain.base)
    const links = new Map<string, { n: number; groups: Set<string[]> }>()
    const polygons = f.cores.flatMap(core => {
      const polygon = corePolygonFacts(core, f.tol)
      return polygon ? [{ core, polygon }] : []
    })
    for (const c of f.circles) {
      const inner = polygons.filter(k => k.polygon.vertices.every(v => Math.abs(dist(v, c.c) - c.r) <= f.tol)).map(k => k.core)
      const outer = polygons.filter(k => isPolygonIncircle(k.polygon, c, f.tol)).map(k => k.core)
      if (inner.length === 0 || outer.length === 0) continue
      const participants = [...inner, ...outer]
      // One circle has one partner overlay. Rebuilding every partner's source
      // IDs for every core turns dense boundary provenance into quadratic work.
      const highlight = [...new Set([c.id, ...participants.flatMap(k => k.shapeIds)])]
      for (const k of participants) {
        const e = links.get(k.id) ?? { n: 0, groups: new Set<string[]>() }
        e.n++
        e.groups.add(highlight)
        links.set(k.id, e)
      }
    }
    const hits: RuleHit[] = []
    for (const [core, e] of links) hits.push({ core, mul: mul ** Math.min(2, e.n),
      highlight: e.groups.size === 1 ? e.groups.values().next().value! : [...new Set([...e.groups].flat())] })
    return hits
  },
})

// ── Concord: several different structure rules at work in one design ──

defineRule({
  id: 'gl.concord', phase: 'global', order: 8, tier: TIER, nameKey: 'rule.gl.concord', descKey: 'rule.gl.concord.desc',
  flavorKey: 'flavor.rule.gl.concord', icon: 'concord', discovery: 'explore', hintKey: 'hint.rule.gl.concord',
  params: ctx => ({ v: ctx.tune('gl.concord.per', BAL.rules.concord.base) * 100 }),
  evaluate(f, ctx) {
    const n = [...f.applied].filter(id => R.rules.get(id)?.phase === 'structure').length
    if (n < 3) return []
    const mul = 1 + ctx.tune('gl.concord.per', BAL.rules.concord.base) * (n - 2)
    return [{ mul, ampMul: 1, value: n, count: n, highlight: [] }]
  },
})

// ── Confluence: two cores of different elements across a vesica fuse their outputs ──

export function findLenses(f: Features): [CircleF, CircleF][] {
  const cs = f.circles
  const lenses: [CircleF, CircleF][] = []
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j]
      if (Math.abs(a.r - b.r) <= f.tol && Math.abs(dist(a.c, b.c) - a.r) <= f.tol) lenses.push([a, b])
    }
  return lenses
}

defineRule({
  id: 'dv.confluence', phase: 'derive', order: 1, tier: TIER, nameKey: 'rule.dv.confluence', descKey: 'rule.dv.confluence.desc',
  flavorKey: 'flavor.rule.dv.confluence', icon: 'confluence', discovery: 'explore', hintKey: 'hint.rule.dv.confluence',
  params: ctx => ({ v: ctx.tune('dv.confluence.coef', BAL.rules.confluence.base) }),
  evaluate: () => [],
  derive(f, ctx, values) {
    const coef = ctx.tune('dv.confluence.coef', BAL.rules.confluence.base)
    const used = new Set<string>()
    const hits: RuleHit[] = []
    const side = (a: CircleF, b: CircleF) =>
      f.cores.filter(k => k.vertices.every(v => contains(a, v, f.tol)) && !contains(b, k.center, f.tol))
    type Pair = { x: Core; y: Core; e: ElementId; v: number; key: string }
    const keys = new Map(f.cores.map(k => [k, coreGeometryKey(k)]))
    const circleKey = (c: CircleF) => JSON.stringify([c.c.x, c.c.y, c.r])
    const better = (a: Pair, b: Pair) => a.v > b.v || a.v === b.v && a.key < b.key
    const bestPair = (A: Core[], B: Core[], key: string, domains: [string, string]): Pair | undefined => {
      let best: Pair | undefined
      for (const x of A) for (const y of B) {
        if (used.has(x.id) || used.has(y.id)) continue
        const e = (ctx.dimension?.level??0)>=3 ? secondaryOf(x.element,y.element) : fusionOf(x.element, y.element)
        if (!e) continue
        const v = coef * Math.sqrt((values.get(x.id) ?? 0) * (values.get(y.id) ?? 0))
          * (ctx.paintFusionGain?.([x.id, y.id], domains, e) ?? 1)
        if (!(v > 0) || best && v < best.v) continue
        const pair = { x, y, e, v, key: JSON.stringify([[keys.get(x), keys.get(y)].sort(), key]) }
        if (!best || better(pair, best)) best = pair
      }
      return best
    }
    // Cache only the best available pair per lens, rather than materializing a
    // potentially quadratic list of every pair of cores. Availability only falls.
    const lenses = findLenses(f).map(([a, b]) => {
      const A = side(a, b), B = side(b, a)
      const key = JSON.stringify([circleKey(a), circleKey(b)].sort())
      return { a, b, A, B, key, best: bestPair(A, B, key, [a.id, b.id]) }
    }).filter(l => l.best)
    while (lenses.length) {
      let selected = -1, best: Pair | undefined
      for (let i = 0; i < lenses.length; i++) {
        const l = lenses[i]
        if (l.best && (used.has(l.best.x.id) || used.has(l.best.y.id))) l.best = bestPair(l.A, l.B, l.key, [l.a.id, l.b.id])
        if (l.best && (!best || better(l.best, best))) { best = l.best; selected = i }
      }
      if (!best) break
      const { a, b } = lenses.splice(selected, 1)[0]
      used.add(best.x.id); used.add(best.y.id)
      hits.push({ produce: { [best.e]: best.v }, value: best.v, sourceIds: [best.x.id, best.y.id], domainIds: [a.id, b.id], highlight: [...best.x.shapeIds, ...best.y.shapeIds, a.id, b.id] })
    }
    return hits
  },
})
