import Decimal from 'break_eternity.js'
import { dist3, v3 } from '../spatial/math'
import type { CircleF, Core, ElementId, SigilAnalysis, SigilDoc } from '../sigil/types'
import { localPaintGeometry, edgeCoverage, circlePaint, circleParameter, shapePaintLength } from './geometry'
import { correspondingColors, paintCoverage, wrappedCoverage } from './profile'
import { paintCaps, paintCoefficient, trackPaintQuota, type PaintContext, type PaintLaw, type PaintLine, type PaintResult } from './types'
import { regionPaint } from './regions'
import { planarColorSymmetry } from './symmetry'

const gm = (xs: number[]) => xs.length ? xs.reduce((n, x) => n * Math.max(0, x), 1) ** (1 / xs.length) : 0
const point = (p: { x: number; y: number }) => v3(p.x, p.y)
const edges = (core: Core) => core.kind === 'spokes' ? core.vertices.map(p => [core.center, p] as const) : core.edges
export interface PlanarPaintSession {
  result: PaintResult
  sourceGain(id: string): number
  fusionGain(sources: string[], domains: string[], element: ElementId, record?: boolean): number
}
/** The same economic pass owns evidence, candidate ordering and displayed results. */
export function planarPaint(a: SigilAnalysis, doc: SigilDoc, ctx: PaintContext, used: number, dilution: number,
  income: Partial<Record<ElementId, string>> = {}, supply?:Map<string,{element:ElementId;value:Decimal}>, regionsComplete = true): PlanarPaintSession {
  const geometry = localPaintGeometry(doc), caps = paintCaps(ctx), allowed = new Set(ctx.colors)
  const regions=regionsComplete&&(ctx.mode==='planar'||ctx.laws.includes('coreRegion'))?regionPaint(a,doc,geometry,ctx.colors):undefined
  const result: PaintResult = { version: 1, complete: geometry.complete, used, budget: ctx.budget, dilution,
    lines: [], source: {}, fusion: {}, ...(ctx.mode==='planar'?{quotaScores:{}}:{}),regionsComplete:regionsComplete&&regions?.complete!==false }
  const sourceScores = new Map<string, Partial<Record<PaintLaw, number>>>(), lineKeys = new Map<string, PaintLine>()
  const cores = a.cores.filter(c => c.core.kind !== 'sub' && c.value > 0).map(c => c.core)
  const record = (law: PaintLaw, score: number, ids: string[], e: ElementId, key: string, applied=true) => {
    const active = ctx.laws.includes(law), value = Math.max(0, Math.min(1, score))
    const line = { law, score: value, gain: active&&applied ? paintCoefficient(ctx, law) * value : 0, active, ids, element: e,
      reason: (!active ? 'research' : !applied ? 'alternative' : value === 0 ? 'color' : dilution < 1 ? 'budget' : undefined) as PaintLine['reason'] }
    const previous = lineKeys.get(key)
    if (!previous) { result.lines.push(line); lineKeys.set(key, line) }
    else if (line.score > previous.score) Object.assign(previous, line)
    if(law!=='core'&&law!=='coreRegion')trackPaintQuota(result,[line])
  }
  const coreScore = (core: Core) => {
    if (!allowed.has(core.element)) return 0
    const region=regions?.source.get(core.id)
    if(ctx.mode==='planar'&&region?.outline!==undefined)return (region.outline*dilution)**2
    if(core.kind==='derived'){
      const paths=doc.shapes.filter(s=>core.shapeIds.includes(s.id)&&s.prim!=='sub'),length=paths.reduce((n,s)=>n+shapePaintLength(s),0)
      const cover=length>0?paths.reduce((n,s)=>n+shapePaintLength(s)*paintCoverage(s.paint,core.element),0)/length:0
      return (cover*dilution)**2
    }
    const segments = edges(core), total = segments.reduce((n, [x, y]) => n + dist3(point(x), point(y)), 0)
    const cover = total > 0 ? segments.reduce((n, [x, y]) => n + dist3(point(x), point(y)) * edgeCoverage(geometry, point(x), point(y), core.element), 0) / total : 0
    return (cover * dilution) ** 2
  }
  for (const core of cores) {
    const score = coreScore(core); sourceScores.set(core.id, { core: score })
    record('core', score, core.shapeIds, core.element, 'core:' + core.id)
    if(ctx.mode==='planar'||ctx.laws.includes('coreRegion')){
      const area=regions?.source.get(core.id),scores=sourceScores.get(core.id)!
      scores.coreRegion=((area?.core??0)*(ctx.mode==='planar'?(area?.separation??1):1)*dilution)**2
      record('coreRegion',scores.coreRegion,core.shapeIds,core.element,'coreRegion:'+core.id)
      if(ctx.mode!=='planar'){
        scores.boundary=((area?.boundary??0)*dilution)**2
        record('boundary',scores.boundary,core.shapeIds,core.element,'boundary:'+core.id)
      }
    }
  }
  // A two-member orbit is a real half-turn of equal closed source circles.
  // Payload element labels may be permuted, but radius, position and paint phase must correspond.
  const circles = a.features.circles
  const rates = new Map(a.cores.map(c => [c.core.id, (supply?.get(c.core.id)?.value ?? new Decimal(c.value)).mul(income[c.core.element] ?? 1)]))
  if(ctx.mode==='planar'&&ctx.laws.includes('symmetry')){
    const anchors=new Map(cores.map(c=>{const s=sourceScores.get(c.id)!;return [c.id,{outline:Math.sqrt(s.core??0)/Math.max(dilution,1e-12),fill:Math.sqrt(s.coreRegion??0)/Math.max(dilution,1e-12)}]}))
    const symmetry=planarColorSymmetry(a,doc,geometry,cores,rates,allowed,anchors,regions?.circleBands)
    // Pattern overlays are optional coloring work. Defer their rewards rather
    // than turning otherwise valid base production into an unfinished sigil.
    if(!symmetry.complete)result.regionsComplete=false
    for(const core of cores){
      const hit=symmetry.sources.get(core.id)
      if(!hit)continue
      const score=hit.score*dilution**2
      sourceScores.get(core.id)!.symmetry=score
      record('symmetry',score,hit.ids,core.element,'symmetry:'+core.id)
      lineKeys.get('symmetry:'+core.id)!.correspondence={units:hit.units*dilution**2,ring:hit.ring*dilution**2}
    }
  }
  const carriers = circles.flatMap(circle => {
    if(ctx.mode==='planar')return []
    const bands = circlePaint(geometry, point(circle.c), circle.r)
    if (!bands.some(b => allowed.has(b.color))) return []
    const members = cores.filter(c => allowed.has(c.element) && bands.some(b => b.color === c.element) && rates.get(c.id)!.gt(0)
      && c.vertices.every(p => Math.hypot(p.x - circle.c.x, p.y - circle.c.y) <= circle.r + a.features.tol))
    return members.length ? [{ circle, members, bands }] : []
  })
  let circleWork = 0, work = 0
  // Empty paint and one-circle core pairs prove no correspondence. Check the
  // host circles before expanding their sources, while keeping real work bounded.
  symmetry: for (let i = 0; i < carriers.length; i++) for (let j = i + 1; j < carriers.length; j++) {
    if (++circleWork > 100000) { result.complete = false; break symmetry }
    const x = carriers[i], y = carriers[j]
    if (Math.abs(x.circle.r - y.circle.r) > a.features.tol
      || Math.hypot(x.circle.c.x - y.circle.c.x, x.circle.c.y - y.circle.c.y) <= a.features.tol) continue
    for (const first of x.members) for (const second of y.members) {
      if (++work > 100000) { result.complete = false; break symmetry }
      if (first.id === second.id) continue
      const rx = rates.get(first.id)!, ry = rates.get(second.id)!
      const balance = Decimal.min(rx, ry).div(Decimal.max(rx, ry)).toNumber()
      const correspondence = allowed.has(first.element) && allowed.has(second.element)
        ? correspondingColors(x.bands, y.bands, first.element, second.element, Math.PI) * dilution : 0
      const score = correspondence ** 2 * balance
      for (const core of [first, second]) {
        const scores = sourceScores.get(core.id)!
        scores.symmetry = Math.max(scores.symmetry ?? 0, score)
        record('symmetry', score, [x.circle.id, y.circle.id, ...first.shapeIds, ...second.shapeIds], core.element, 'symmetry:' + core.id)
      }
    }
  }
  for (const core of cores) {
    const scores=sourceScores.get(core.id)!
    const contribution=(law:PaintLaw)=>ctx.laws.includes(law)?paintCoefficient(ctx,law)*(scores[law]??0):0
    const gain=ctx.mode==='planar'?Math.max(contribution('core'),contribution('coreRegion'))+contribution('symmetry')
      :Object.keys(scores).reduce((n,law)=>n+contribution(law as PaintLaw),0)
    result.source[core.id]=1+Math.min(caps[0],gain)
    if(ctx.mode==='planar'){
      const alternative=contribution('core')>=contribution('coreRegion')?'coreRegion':'core'
      const line=lineKeys.get(alternative+':'+core.id)
      if(line?.active&&line.gain>0){line.gain=0;line.reason='alternative'}
      trackPaintQuota(result,[lineKeys.get('core:'+core.id)!,lineKeys.get('coreRegion:'+core.id)!].filter(Boolean))
    }
  }
  result.scores=Object.fromEntries(sourceScores)
  const byCore = new Map(cores.map(c => [c.id, c])), byCircle = new Map(circles.map(c => [c.id, c]))
  const contactWindows = (first: CircleF, second: CircleF, e: ElementId) => {
    if (!allowed.has(e)) return 0
    const dx = second.c.x - first.c.x, dy = second.c.y - first.c.y, d = Math.hypot(dx, dy)
    if (!(d > 0 && d < first.r + second.r && d > Math.abs(first.r - second.r))) return 0
    const x = (first.r ** 2 - second.r ** 2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, first.r ** 2 - x * x))
    const base = { x: first.c.x + dx * x / d, y: first.c.y + dy * x / d }, bands = circlePaint(geometry, point(first.c), first.r)
    return Math.min(...[-1, 1].map(sign => {
      const p = v3(base.x - sign * dy * y / d, base.y + sign * dx * y / d)
      const t = circleParameter(geometry, point(first.c), first.r, v3(0, 0, 1), p)
      return wrappedCoverage(bands, e, t, .125) * dilution
    }))
  }
  return { result, sourceGain: id => result.source[id] ?? 1,
    fusionGain(ids, domains, e, keep = false) {
      const key = e + ':' + domains.join('|') + ':' + ids.join('|'), cs = ids.map(id => byCore.get(id)), ds = domains.map(id => byCircle.get(id))
      if (cs.length !== 2 || cs.some(c => !c) || ds.length !== 2 || ds.some(d => !d)) return 1
      const weave = gm(cs.map((c, i) => contactWindows(ds[i]!, ds[1 - i]!, c!.element))) ** 2
      const compound = allowed.has(e) ? gm(ds.map(d => paintCoverage(circlePaint(geometry, point(d!.c), d!.r), e) * dilution)) ** 2 : 0
      const area=regions?.fusion(ids,domains,e),filled=((area?.region??0)*dilution)**2,band=ctx.mode==='planar'?((area?.band??0)*dilution)**2:0
      const region=Math.max(filled,band),boundary=((area?.boundary??0)*dilution)**2
      const regional=(ctx.laws.includes('fusionRegion')?paintCoefficient(ctx,'fusionRegion')*region:0)
        +(ctx.laws.includes('boundary')?paintCoefficient(ctx,'boundary')*boundary:0)
      const weaveGain=ctx.laws.includes('weave')?paintCoefficient(ctx,'weave')*weave:0,domainGain=ctx.laws.includes('domain')?paintCoefficient(ctx,'domain')*compound:0
      const best=Math.max(weaveGain,domainGain,regional),useRegion=regional===best,useWeave=!useRegion&&weaveGain===best
      const gain = 1 + Math.min(caps[1],best)
      if (keep) {
        result.fusion[key] = gain
        const highlight = [...domains, ...cs.flatMap(c => c!.shapeIds)]
        if(ctx.mode!=='planar'||ctx.laws.includes('weave'))record('weave', weave, highlight, e, 'weave:' + key,ctx.mode!=='planar'||useWeave)
        if(ctx.mode!=='planar'||ctx.laws.includes('domain'))record('domain', compound, highlight, e, 'domain:' + key,ctx.mode!=='planar'||!useRegion&&!useWeave)
        if(ctx.mode==='planar'||ctx.laws.includes('fusionRegion')){
          record('fusionRegion',region,highlight,e,'fusionRegion:'+key,useRegion);record('boundary',boundary,highlight,e,'boundary:'+key,useRegion)
          if(ctx.mode==='planar')lineKeys.get('fusionRegion:'+key)!.fusionCoverage={area:filled,band}
        }
      }
      return gain
    },
  }
}
