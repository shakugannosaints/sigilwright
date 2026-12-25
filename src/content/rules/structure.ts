import { corePolygonFacts, compoundStarPairs, isPolygonIncircle } from '../../core/geometry/facts'
import { boundaryIndex } from '../../core/geometry/entities'
import { defineRule } from '../../core/registry'
import { dist, inConvexPolygon, nearV } from '../../core/math/vec'
import { BAL } from '../economy/balance'
import { STAR_COMPOUNDS } from '../primitives/shapes'
import type { Features, RuleHit } from '../../core/sigil/types'
type StarglowFact = { core: number; ids: string[]; n: number }
const starglowCache = new Map<string, StarglowFact[]>()
let starglowWeight = 0

/** Pure enclosure relations; the current research coefficient is applied later. */
export function starglowFactsUncached(f: Features): StarglowFact[] {
  const index = boundaryIndex(f)
  const stars = index.stars.map(s => ({ ids: s.sourceIds, n: s.geom.star!.n, regions: [s.geom.star!.inner] }))
  for (const { n, sides } of STAR_COMPOUNDS) {
    for (const pair of compoundStarPairs(index.polygons, sides, f.tol)) stars.push({ ids: pair.ids, n, regions: pair.regions })
  }
  const facts: StarglowFact[] = []
  for (const [index, core] of f.cores.entries()) {
    if (!core.vertices.length) continue
    let best: { ids: string[]; n: number } | undefined
    for (const s of stars) {
      // Provenance is for highlighting. Enclosure depends on this core's own
      // vertices; the two outer polygons naturally fail that geometric test.
      if (core.vertices.every(v => s.regions.every(region => inConvexPolygon(v, region, f.tol))))
        if (!best || s.n > best.n) best = s
    }
    if (best) facts.push({ core: index, ids: best.ids, n: best.n })
  }
  return facts
}

function starglowFacts(f: Features): StarglowFact[] {
  const key = JSON.stringify([f.tol, f.cores.map(c => [c.shapeIds, c.vertices]),
    boundaryIndex(f).outlines.filter(s => s.polygon?.regular || s.geom.star).map(s => [s.sourceIds, s.geom.vertices, s.geom.curves, s.geom.star])])
  const cached = starglowCache.get(key)
  if (cached) { starglowCache.delete(key); starglowCache.set(key, cached); return cached }
  const facts = starglowFactsUncached(f)
  starglowCache.set(key, facts); starglowWeight += key.length * 2
  while (starglowCache.size > 1 && (starglowCache.size > 1024 || starglowWeight > 16 * 1024 * 1024)) {
    const first = starglowCache.keys().next().value!
    starglowWeight -= first.length * 2; starglowCache.delete(first)
  }
  return facts
}

defineRule({
  id: 'st.circum', phase: 'structure', order: 1, nameKey: 'rule.st.circum', descKey: 'rule.st.circum.desc', flavorKey: 'flavor.rule.st.circum',
  icon: 'circumcircle', discovery: 'start',
  evaluate(f, ctx) {
    const mul = 5 * ctx.tune('st.circum.mul', 1)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const c = f.circles.find(c => core.vertices.length > 0 && core.vertices.every(v => Math.abs(dist(v, c.c) - c.r) <= f.tol))
      if (c) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, c.id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.incircle', phase: 'structure', order: 2, nameKey: 'rule.st.incircle', descKey: 'rule.st.incircle.desc', flavorKey: 'flavor.rule.st.incircle',
  icon: 'incircle', discovery: 'explore', hintKey: 'hint.rule.st.incircle',
  params: ctx => ({ v: ctx.tune('st.incircle.mul', BAL.rules.incircle.base) }),
  evaluate(f, ctx) {
    const mul = ctx.tune('st.incircle.mul', BAL.rules.incircle.base)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const polygon = corePolygonFacts(core, f.tol)
      if (!polygon) continue
      const c = f.circles.find(c => isPolygonIncircle(polygon, c, f.tol))
      if (c) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, c.id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.echo', phase: 'structure', order: 3, nameKey: 'rule.st.echo', descKey: 'rule.st.echo.desc', flavorKey: 'flavor.rule.st.echo',
  icon: 'ring', discovery: 'explore', hintKey: 'hint.rule.st.echo',
  params: ctx => {
    const a = ctx.tune('st.echo.a', BAL.rules.echo.base), d = ctx.tune('st.echo.decay', 0.6)
    return { a, d, v: 1 + a * 0.4 / (1 - d) }
  },
  evaluate(f, ctx) {
    const a = ctx.tune('st.echo.a', BAL.rules.echo.base)
    // Each ring pays decay× the previous one (normalised so 0.6 matches the classic curve); «长回响» raises it.
    const decay = ctx.tune('st.echo.decay', 0.6)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const rings = f.circles.filter(c => nearV(c.c, core.center, f.tol) && c.r > core.circumR + f.tol)
      if (rings.length === 0) continue
      const n = rings.length
      hits.push({ core: core.id, mul: 1 + a * 0.4 * ((1 - decay ** n) / (1 - decay)), count: n, highlight: [...core.shapeIds, ...rings.map(r => r.id)] })
    }
    return hits
  },
})

defineRule({
  id: 'st.vesica', phase: 'structure', order: 4, nameKey: 'rule.st.vesica', descKey: 'rule.st.vesica.desc', flavorKey: 'flavor.rule.st.vesica',
  icon: 'vesica', discovery: 'explore', hintKey: 'hint.rule.st.vesica',
  params: ctx => ({ v: ctx.tune('st.vesica.mul', BAL.rules.vesica.base) }),
  evaluate(f, ctx) {
    const mul = ctx.tune('st.vesica.mul', BAL.rules.vesica.base)
    const cs = f.circles
    const lenses: [typeof cs[number], typeof cs[number]][] = []
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i], b = cs[j]
        if (Math.abs(a.r - b.r) <= f.tol && Math.abs(dist(a.c, b.c) - a.r) <= f.tol) lenses.push([a, b])
      }
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const lens = lenses.find(([a, b]) => core.vertices.every(v => dist(v, a.c) <= a.r + f.tol && dist(v, b.c) <= b.r + f.tol))
      if (lens) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, lens[0].id, lens[1].id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.starglow', phase: 'structure', order: 5, nameKey: 'rule.st.starglow', descKey: 'rule.st.starglow.desc', flavorKey: 'flavor.rule.st.starglow',
  icon: 'star', discovery: 'explore', hintKey: 'hint.rule.st.starglow',
  params: ctx => ({ v: ctx.tune('st.starglow.per', BAL.rules.starglow.base) * 100 }),
  evaluate(f, ctx) {
    const per = ctx.tune('st.starglow.per', BAL.rules.starglow.base)
    return starglowFacts(f).map(s => {
      const core = f.cores[s.core]
      return { core: core.id, mul: 1 + per * s.n, value: s.n, highlight: [...core.shapeIds, ...s.ids] }
    })
  },
})
