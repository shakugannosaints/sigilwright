import { R } from '../../src/core/registry'
import type { Game } from '../../src/core/economy/game'
import { projectProgress } from '../../src/content/economy/projects'

export interface StageCheckpoint {
  ward: number
  phase: 'restored-entry' | 'middle' | 'late'
  fraction: number
  hours: number
}

/** Record the actual UI/policy target without running a recovery forecast. */
export function resetAuditTarget(g: Game, method: 'reforge' | 'ascend' | 'unify'): string {
  return g.prestigePreview(method === 'unify' ? 'unity' : method, { recovery: false }).target
}

/** Observe the current state before a ward transition, as well as after ticks. */
export function captureStageCheckpoints(g: Game, captured: Set<string>, emit: (row: StageCheckpoint) => void): void {
  const ward = g.state.ward
  const remaining = [['restored-entry', 0], ['middle', .45], ['late', .85]] as const
  if (remaining.every(([phase]) => captured.has(`${ward}:${phase}`)) || !g.recoveryInvestmentsReady()) return
  const projects = R.projects.all().filter(p => p.chapter === ward)
  if (!projects.length) return
  const fraction = projects.reduce((sum, p) => sum + projectProgress(g, p).fraction, 0) / projects.length
  for (const [phase, minimum] of remaining) {
    const key = `${ward}:${phase}`
    if (fraction < minimum || captured.has(key)) continue
    captured.add(key)
    emit({ ward, phase, fraction, hours: g.state.life.playTime / 3600 })
  }
}
