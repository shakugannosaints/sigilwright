import { defineLeyNamed, defineLeyRule } from '../../core/registry'
import type { LeyCtx } from '../../core/ley/ley'
import type { LeyEvidence, LeyGeometry } from '../../core/ley/support'
import { crossingEvidence } from '../../core/ley/support'
import { BAL } from '../economy/balance'

const L5 = BAL.ch5.rules, PHI = (1 + Math.sqrt(5)) / 2
/** Preserve earned tuning increments; weights reproduce the calibrated reference stage. */
export const leyRuleWeight = (ctx: LeyCtx, family: 'line' | 'ratio' | 'cross') => family === 'cross'
  ? Math.max(0, ctx.tune('ley.cross', L5.cross) - 1)
  : Math.max(0, ctx.tune(`ley.${family}`, L5[family]) * BAL.ch5.supportScale[family])

const collinear = (g: LeyGeometry) => g.tracks.flatMap((t, i) => t.kind === 'segment' && g.members[i].length >= 3 ? [i] : [])
const lineWeight = (g: LeyGeometry, t: number, ctx: LeyCtx) => leyRuleWeight(ctx, 'line') * Math.min(BAL.ch5.supportCap, g.members[t].length - 2)
defineLeyRule({
  id: 'ley.line', nameKey: 'ley.rule.line', icon: 'segment', order: 0,
  params: ctx => ({ weight: leyRuleWeight(ctx, 'line'), cap: BAL.ch5.supportCap }),
  evidence: (g, ctx) => collinear(g).map(t => ({ family: 'ley.line', receivers: g.members[t], witnesses: g.members[t], tracks: [t], weight: lineWeight(g, t, ctx) })),
})
defineLeyRule({
  id: 'ley.cross', nameKey: 'ley.rule.cross', icon: 'junction', order: 1,
  params: ctx => ({ weight: leyRuleWeight(ctx, 'cross') }),
  evidence: (g, ctx) => crossingEvidence(g, count => (count - 1) * leyRuleWeight(ctx, 'cross')),
})
defineLeyRule({
  id: 'ley.ratio', nameKey: 'ley.rule.ratio', icon: 'spiral', order: 2,
  params: ctx => ({ weight: leyRuleWeight(ctx, 'ratio'), tol: L5.ratioTol * 100 }),
  evidence(g, ctx) {
    const result: LeyEvidence[] = []
    for (const t of collinear(g)) {
      const ids = g.members[t], u = g.tracks[t].direction
      const coordinates = ids.map(i => g.points[i].x * u.x + g.points[i].y * u.y).sort((a, b) => a - b)
      const gaps = coordinates.slice(1).map((n, i) => n - coordinates[i])
      let hits = 0
      for (let j = 1; j < gaps.length; j++) if (Math.min(gaps[j], gaps[j - 1]) > 1e-6) {
        const ratio = Math.max(gaps[j] / gaps[j - 1], gaps[j - 1] / gaps[j])
        if ([2, PHI].some(target => Math.abs(ratio / target - 1) <= L5.ratioTol)) hits++
      }
      if (!hits) continue
      const line = lineWeight(g, t, ctx), spacing = leyRuleWeight(ctx, 'ratio') * hits / (ids.length - 2)
      result.push({ family: 'ley.ratio', receivers: ids, witnesses: ids, tracks: [t], weight: line + spacing,
        parts: { 'ley.line': line, 'ley.ratio': spacing } })
    }
    return result
  },
})

// Every complete configuration supplies an ordinary proof to the same settlement.
for (const [id, icon, pointCount, memberships] of [
  ['quad', 'square', 6, [[0,1,2],[0,3,4],[1,3,5],[2,4,5]]],
  ['grid', 'hex', 9, [[1,2,5],[0,7,8],[3,4,6],[1,3,7],[0,5,6],[2,4,8],[0,1,4],[0,2,3]]],
  ['pappus', 'junction', 9, [[0,1,2],[3,4,5],[0,4,8],[1,3,8],[0,5,7],[2,3,7],[1,5,6],[2,4,6],[6,7,8]]],
  ['desargues', 'tri', 10, [[0,1,4],[0,2,5],[0,3,6],[1,2,7],[4,5,7],[2,3,8],[5,6,8],[1,3,9],[4,6,9],[7,8,9]]],
] as const) defineLeyNamed({ id, icon, nameKey: `ley.named.${id}`, flavorKey: `ley.named.${id}.flavor`,
  order: ['quad', 'grid', 'pappus', 'desargues'].indexOf(id), weight: BAL.ch5.named[id], pattern: { pointCount, memberships } })
