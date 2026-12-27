import '../../content'
import { Game, type CurveScoreResult } from '../../core/economy/game'
import type { ResetLayer } from '../../core/economy/reset'

export function installRecoveryWorker() {
  self.onmessage = ({ data }: MessageEvent<{ id: number; snapshot: string; layer: ResetLayer; scores: CurveScoreResult[] }>) => {
    try {
      const g = Game.fromRuntimeSnapshot(data.snapshot)
      for (const score of data.scores) g.rememberCurveScore(score)
      const seconds = g.prestigePreview(data.layer).recoverySeconds
      self.postMessage({ id: data.id, seconds, missing: g.recoveryMissingIncome(data.layer) })
    } catch (error) { self.postMessage({ id: data.id, error: String(error) }) }
  }
}
