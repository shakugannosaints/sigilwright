import { defineRule } from '../../core/registry'
import { EPS, closestOnSegment, dist, inConvexPolygon, nearV } from '../../core/math/vec'
import type { Core, Features, RuleHit } from '../../core/sigil/types'

const circleIds = (f: Features, core: Core) => f.circles.filter(c => !core.shapeIds.includes(c.id))

defineRule({
  id: 'st.circum', phase: 'structure', order: 1, nameKey: 'rule.st.circum', descKey: 'rule.st.circum.desc', flavorKey: 'flavor.rule.st.circum',
  icon: 'circumcircle', discovery: 'start',
  evaluate(f, ctx) {
    const mul = 5 * ctx.tune('st.circum.mul', 1)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const c = circleIds(f, core).find(c => core.vertices.every(v => Math.abs(dist(v, c.c) - c.r) <= EPS))
      if (c) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, c.id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.incircle', phase: 'structure', order: 2, nameKey: 'rule.st.incircle', descKey: 'rule.st.incircle.desc', flavorKey: 'flavor.rule.st.incircle',
  icon: 'incircle', discovery: 'free',
  evaluate(f, ctx) {
    const mul = 2 * ctx.tune('st.incircle.mul', 1)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      if (core.kind !== 'polygon' || core.edges.length < 3) continue
      const c = circleIds(f, core).find(c => core.edges.every(([a, b]) => {
        const q = closestOnSegment(c.c, a, b)
        return q.t > 1e-6 && q.t < 1 - 1e-6 && Math.abs(dist(q.point, c.c) - c.r) <= EPS
      }))
      if (c) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, c.id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.echo', phase: 'structure', order: 3, nameKey: 'rule.st.echo', descKey: 'rule.st.echo.desc', flavorKey: 'flavor.rule.st.echo',
  icon: 'ring', discovery: 'research', research: 'r.concentric',
  evaluate(f, ctx) {
    const a = 0.6 * ctx.tune('st.echo.a', 1)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const rings = circleIds(f, core).filter(c => nearV(c.c, core.center, EPS) && c.r > core.circumR + EPS)
      if (rings.length === 0) continue
      const n = rings.length
      hits.push({ core: core.id, mul: 1 + a * (1 - 0.6 ** n), count: n, highlight: [...core.shapeIds, ...rings.map(r => r.id)] })
    }
    return hits
  },
})

defineRule({
  id: 'st.vesica', phase: 'structure', order: 4, nameKey: 'rule.st.vesica', descKey: 'rule.st.vesica.desc', flavorKey: 'flavor.rule.st.vesica',
  icon: 'vesica', discovery: 'hidden', research: 'r.vesica',
  evaluate(f, ctx) {
    const mul = 3 * ctx.tune('st.vesica.mul', 1)
    const cs = f.circles
    const lenses: [typeof cs[number], typeof cs[number]][] = []
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i], b = cs[j]
        if (Math.abs(a.r - b.r) <= EPS && Math.abs(dist(a.c, b.c) - a.r) <= EPS) lenses.push([a, b])
      }
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      const lens = lenses.find(([a, b]) => core.vertices.every(v => dist(v, a.c) <= a.r + EPS && dist(v, b.c) <= b.r + EPS))
      if (lens) hits.push({ core: core.id, mul, highlight: [...core.shapeIds, lens[0].id, lens[1].id] })
    }
    return hits
  },
})

defineRule({
  id: 'st.starglow', phase: 'structure', order: 5, nameKey: 'rule.st.starglow', descKey: 'rule.st.starglow.desc', flavorKey: 'flavor.rule.st.starglow',
  icon: 'star', discovery: 'research', research: 'r.star',
  evaluate(f, ctx) {
    const per = 0.25 * ctx.tune('st.starglow.per', 1)
    const stars = f.active.filter(s => s.family === 'star' && s.geom.star)
    const hits: RuleHit[] = []
    for (const core of f.cores) {
      let best: { id: string; n: number } | undefined
      for (const s of stars) {
        if (core.shapeIds.includes(s.id)) continue
        if (core.vertices.every(v => inConvexPolygon(v, s.geom.star!.inner, EPS))) {
          const n = s.geom.star!.n
          if (!best || n > best.n) best = { id: s.id, n }
        }
      }
      if (best) hits.push({ core: core.id, mul: 1 + per * best.n, value: best.n, highlight: [...core.shapeIds, best.id] })
    }
    return hits
  },
})
