import type { GuideStepDef } from './types'

export interface StagePos {
  stage: number
  /** 1-based position of the step within its stage. */
  index: number
  total: number
}

/** Where a step sits inside its stage (steps without a stage count as stage 1). */
export function stagePos(steps: readonly GuideStepDef[], id: string): StagePos | undefined {
  const step = steps.find(s => s.id === id)
  if (!step) return undefined
  const stage = step.stage ?? 1
  const same = [...steps].filter(s => (s.stage ?? 1) === stage).sort((a, b) => a.order - b.order)
  return { stage, index: same.findIndex(s => s.id === id) + 1, total: same.length }
}

/** Stages whose final outstanding steps are among `newly` (all their steps are now done). */
export function stagesCompleted(steps: readonly GuideStepDef[], done: readonly string[], newly: readonly string[]): number[] {
  const all = new Set([...done, ...newly])
  const touched = new Set(steps.filter(s => newly.includes(s.id)).map(s => s.stage ?? 1))
  return [...touched].filter(st => steps.filter(s => (s.stage ?? 1) === st).every(s => all.has(s.id))).sort((a, b) => a - b)
}
