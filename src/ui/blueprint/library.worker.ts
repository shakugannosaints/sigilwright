import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { computeSummary, type SummaryRequest } from './librarySummaries'
import { observePerformance } from '../../core/performance'

export function installLibraryWorker() {
  let game: Game | undefined, seq = 0
  observePerformance(s => self.postMessage({ seq, performanceMs: s.ms }))

  self.onmessage = (event: MessageEvent<{ seq: number; snapshot: string; requests: SummaryRequest[] }>) => {
    seq = event.data.seq
    try {
      const g = new Game(deserialize(event.data.snapshot))
      if (game) g.reuseAnalysisCaches(game)
      game = g
      const requests = event.data.requests
      for (let i = 0; i < requests.length; i++) {
        const result = computeSummary(g, requests[i]), points = result.preview!.points
        self.postMessage({ seq, results: [result], done: i + 1 >= requests.length }, { transfer: [points.xy.buffer, points.offsets.buffer, points.ids.buffer] })
      }
      if (!requests.length) self.postMessage({ seq, results: [], done: true })
    } catch (error) { self.postMessage({ seq, error: String(error) }) }
  }
}
