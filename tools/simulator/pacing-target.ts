/** Duration is descriptive. Growth intervals guide offline fixed-price training. */
export const PACING_TARGET = {
  durationPolicy: 'reference',
  hours: 200,
  tolerance: 0.1,
  cohort: 'competent',
  // Budget for tuning, not a timer or additional requirement in Game.
  chapterHours: [2, 18, 30, 40, 50, 60],
  growthSeconds: [420, 420, 420, 420, 420, 420],
  description: '优先连续成长、可行动优化和平稳操作负担；总时长和章节预算仅作参考。',
} as const

export function pacingVerdict(_hours: number, ending: boolean, cohort: string) {
  if (!ending) return 'incomplete'
  if (cohort !== PACING_TARGET.cohort) return 'comparison'
  return 'reference'
}
