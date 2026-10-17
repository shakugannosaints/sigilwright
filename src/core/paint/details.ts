import { appendPaintLines, PAINT_LINE_LIMIT, type PaintContributionSummary, type PaintLine, type PaintResult } from './types'

export const PAINT_DETAIL_LIMIT = 512
type Contributions = 'source' | 'fusion'
export function paintContributionSummary(result: PaintResult, key: Contributions): PaintContributionSummary {
  const summary = result.contributionSummary?.[key]
  if (summary) return summary
  let count=0,min=Infinity,max=1
  for (const value of Object.values(result[key])) if (value > 1) { count++;min=Math.min(min,value);max=Math.max(max,value) }
  return { count:String(count), min:count ? min : 1, max }
}
const merge = (a: PaintContributionSummary, b: PaintContributionSummary): PaintContributionSummary => ({
  count:(BigInt(a.count)+BigInt(b.count)).toString(),
  min:a.count === '0' ? b.min : b.count === '0' ? a.min : Math.min(a.min,b.min),
  max:Math.max(a.max,b.max),
})

/** Project diagnostics only AFTER local settlement. Source gain lookups and
 * fusion evidence must be complete while computing the real Decimal output. */
export function appendInheritedPaint(result: PaintResult, child: PaintResult, prefix: string): void {
  const summaries = { source:paintContributionSummary(result,'source'), fusion:paintContributionSummary(result,'fusion') }
  for (const key of ['source','fusion'] as const) summaries[key] = merge(summaries[key],paintContributionSummary(child,key))
  result.contributionSummary = summaries
  const project = <T>(target: Record<string,T>, source: Record<string,T>) => {
    const room = Math.max(0,PAINT_DETAIL_LIMIT-Object.keys(target).length), entries = Object.entries(source)
    if (entries.length > room) result.linesTruncated = true
    for (const [id,value] of entries.slice(0,room)) target[prefix+'/'+id] = value
  }
  project(result.source,child.source); project(result.fusion,child.fusion)
  if (result.scores && child.scores) project(result.scores,child.scores)
  let lines = child.lines
  if (result.lines.length + lines.length > PAINT_LINE_LIMIT) {
    const best = new Map<string,PaintLine>()
    for (const line of lines) {
      const old = best.get(line.law)
      if (!old || line.score > old.score || line.score === old.score && line.gain > old.gain) best.set(line.law,line)
    }
    lines = [...lines.slice(0,Math.max(0,PAINT_LINE_LIMIT-result.lines.length-best.size)),...best.values()]
    result.linesTruncated = true
  }
  appendPaintLines(result,lines.map(l => ({ ...l,ids:[prefix,...l.ids.map(id=>prefix+'/'+id)] })),child.linesTruncated)
}
