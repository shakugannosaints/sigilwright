import type { SigilAnalysis, SigilDoc } from '../sigil/types'
import { v3 } from '../spatial/math'
import { circlePaint, localPaintGeometry } from './geometry'
import { paintCoefficient, trackPaintQuota, type PaintBand, type PaintContext, type PaintResult } from './types'
import { regionPaint } from './regions'

/** Radial correspondence uses physical paint, so stroke subdivision, rotation,
 * coincident copies and guide tools cannot multiply the evidence. */
function correspondence(a: PaintBand[], b: PaintBand[], ctx: PaintContext) {
  const cuts = [...new Set([0, 1, ...a.flatMap(x => [x.from, x.to]), ...b.flatMap(x => [x.from, x.to])])].sort((x, y) => x - y)
  let same = 0, different = 0
  const pairs=new Map<string,number>()
  for (let i = 1; i < cuts.length; i++) {
    const t = (cuts[i - 1] + cuts[i]) / 2
    const x = a.find(x => x.from <= t && t < x.to), y = b.find(x => x.from <= t && t < x.to)
    if (!x || !y || !ctx.colors.includes(x.color) || !ctx.colors.includes(y.color)) continue
    const n = (cuts[i] - cuts[i - 1]) * Math.min(x.strength, y.strength)
    if(ctx.mode==='planar'){
      const key=x.color+':'+y.color
      pairs.set(key,(pairs.get(key)??0)+n)
      continue
    }
    if (x.color === y.color) same += n
    else different += n
  }
  if(ctx.mode==='planar')for(const [pair,score]of pairs){
    const [x,y]=pair.split(':')
    if(x===y)same=Math.max(same,score)
    else different=Math.max(different,score)
  }
  return { same, different }
}

/** Amplifiers have no source cores. Their coating has its own bounded laws,
 * sharing the very same full-instance quota as every other coating law. */
export function amplifierPaint(a: SigilAnalysis, doc: SigilDoc, ctx: PaintContext, result: PaintResult): PaintResult {
  if (a.kind !== 'amplifier' || a.m <= 1 || a.T <= 0) return result
  const geometry = localPaintGeometry(doc), tol = a.features.tol
  const regions=ctx.mode==='planar'?regionPaint(a,doc,geometry,ctx.colors):undefined
  const circles = a.features.circles.filter(c => a.features.active.some(s => s.id === c.id))
  const groups: typeof circles[] = []
  for (const circle of circles) {
    const group = groups.find(xs => Math.hypot(xs[0].c.x - circle.c.x, xs[0].c.y - circle.c.y) <= tol)
    if (group) group.push(circle)
    else groups.push([circle])
  }
  const best = { ampCapacity: { score: 0, ids: [] as string[] }, ampFollow: { score: 0, ids: [] as string[] } }
  for (const group of groups) {
    const distinct = group.sort((x, y) => x.r - y.r).filter((c, i, xs) => !i || c.r - xs[i - 1].r > tol)
    for (let i = 1; i < distinct.length; i++) {
      const x = distinct[i - 1], y = distinct[i]
      const bands = (c: typeof x) => regions?.circleBands(c)??circlePaint(geometry, v3(c.c.x, c.c.y), c.r)
      const match = correspondence(bands(x), bands(y), ctx)
      for (const [law, coverage] of [['ampCapacity', match.same], ['ampFollow', match.different]] as const) {
        const score = (coverage * result.dilution) ** 2
        if (score > best[law].score) best[law] = { score, ids: [x.id, y.id] }
      }
    }
  }
  const lines = (['ampCapacity', 'ampFollow'] as const).map(law => {
    const active = ctx.laws.includes(law), { score, ids } = best[law]
    return { law, score, ids, active, gain: active ? paintCoefficient(ctx, law) * score : 0,
      reason: !active ? 'research' as const : !score ? 'color' as const : result.dilution < 1 ? 'budget' as const : undefined }
  })
  const complete = result.complete && geometry.complete
  trackPaintQuota(result,lines)
  return { ...result, complete, lines: [...result.lines, ...lines],
    amplifier: { capacity: complete ? 1 + lines[0].gain : 1, follow: complete ? lines[1].gain : 0 } }
}
