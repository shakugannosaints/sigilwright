import { defineRule } from '../../core/registry'
import { closestOnSegment, dist, inConvexPolygon, nearV } from '../../core/math/vec'
import { BAL } from '../economy/balance'
import type { Core, Features, RuleHit } from '../../core/sigil/types'

const circleIds = (f: Features, core: Core) => f.circles.filter(c => !core.shapeIds.includes(c.id))

defineRule({
  id: 'st.circum', phase: 'structure', order: 1, nameKey: 'rule.st.circum', descKey: 'rule.st.circum.desc', flavorKey: 'flavor.rule.st.circum',
  icon: 'circumcircle', discovery: 'start',
  evaluate(f, ctx) {
    const mul = 5 * ctx.tune('st.circum.mul', 1)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const c = circleIds(f, core).find(c => core.vertices.every(v => Math.abs(dist(v, c.c) - c.r) <= f.tol))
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
      if (core.kind !== 'polygon' || core.edges.length < 3) continue
      const c = circleIds(f, core).find(c => core.edges.every(([a, b]) => {
        const q = closestOnSegment(c.c, a, b)
        return q.t > 1e-6 && q.t < 1 - 1e-6 && Math.abs(dist(q.point, c.c) - c.r) <= f.tol
      }))
      if (c) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, c.id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.echo', phase: 'structure', order: 3, nameKey: 'rule.st.echo', descKey: 'rule.st.echo.desc', flavorKey: 'flavor.rule.st.echo',
  icon: 'ring', discovery: 'explore', hintKey: 'hint.rule.st.echo',
  params: ctx => ({ a: ctx.tune('st.echo.a', BAL.rules.echo.base), v: 1 + ctx.tune('st.echo.a', BAL.rules.echo.base) }),
  evaluate(f, ctx) {
    const a = ctx.tune('st.echo.a', BAL.rules.echo.base)
    // Each ring pays decay× the previous one (normalised so 0.6 matches the classic curve); «长回响» raises it.
    const decay = ctx.tune('st.echo.decay', 0.6)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const rings = circleIds(f, core).filter(c => nearV(c.c, core.center, f.tol) && c.r > core.circumR + f.tol)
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
    const stars = f.active.filter(s => s.family === 'star' && s.geom.star)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      let best: { id: string; n: number } | undefined
      for (const s of stars) {
        if (core.shapeIds.includes(s.id)) continue
        if (core.vertices.every(v => inConvexPolygon(v, s.geom.star!.inner, f.tol))) {
          const n = s.geom.star!.n
          if (!best || n > best.n) best = { id: s.id, n }
        }
      }
      if (best) hits.push({ core: core.id, mul: 1 + per * best.n, value: best.n, highlight: [...core.shapeIds, best.id] })
    }
    return hits
  },
})
