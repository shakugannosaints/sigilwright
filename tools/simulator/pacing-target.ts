/** Campaign pacing is a cohort target, never a minimum play-time unlock. */
export const PACING_TARGET = {
  hours: 200,
  tolerance: 0.1,
  cohort: 'competent',
  // Budget for tuning, not a timer or additional requirement in Game.
  chapterHours: [2, 18, 30, 40, 50, 60],
  description: '熟练玩家优化构图、地脉、升级与重置；极限构图允许更快。',
} as const

export function pacingVerdict(hours: number, ending: boolean, cohort: string) {
  if (!ending) return 'incomplete'
  if (cohort !== PACING_TARGET.cohort) return 'comparison'
  const ratio = hours / PACING_TARGET.hours
  return ratio < 1 - PACING_TARGET.tolerance ? 'fast' : ratio > 1 + PACING_TARGET.tolerance ? 'slow' : 'target'
}
