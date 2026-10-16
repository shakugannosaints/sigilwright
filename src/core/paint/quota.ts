import type { PaintLaw, PaintResult } from './types'

/** A complete effective coloring relation occupies eight points. The root and
 * all finite children share the strongest evidence for each law. Decorative
 * paint, physical size, subdivision and repeated placements cannot add cost. */
export const PLANAR_PAINT_QUOTA = 8
export function planarPaintQuota(result: PaintResult): { used: number; usage: Partial<Record<PaintLaw, number>> } {
  const scores: Partial<Record<PaintLaw, number>> = {...result.quotaScores}
  if(!result.quotaScores)for (const line of result.lines) if (line.active && line.gain > 0)
    scores[line.law] = Math.max(scores[line.law] ?? 0, Math.min(1, Math.max(0, line.score)))
  // Outlining and filling are alternative ways to support the same sources.
  if ((scores.core ?? 0) >= (scores.coreRegion ?? 0)) delete scores.coreRegion
  else delete scores.core
  const usage = Object.fromEntries(Object.entries(scores).map(([law, score]) => [law, PLANAR_PAINT_QUOTA * Math.sqrt(score!)]))
  return { used: Object.values(usage).reduce((sum, n) => sum + n, 0), usage }
}
