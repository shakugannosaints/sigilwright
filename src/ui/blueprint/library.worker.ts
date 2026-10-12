import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { computeSummary, type SummaryRequest } from './librarySummaries'
import { observePerformance } from '../../core/performance'

export function installLibraryWorker() {
  let game: Game | undefined, seq = 0
  observePerformance(s => self.postMessage({ seq, performanceMs: s.ms }))

  self.onmessage = (event: MessageEvent<{ seq: number; snapshot?: string; requests: SummaryRequest[] }>) => {
    seq = event.data.seq
    try {
      const g = event.data.snapshot === undefined ? game : new Game(deserialize(event.data.snapshot))
      if (!g) throw new Error('Library requires an initial snapshot')
      if (game && game !== g) g.reuseAnalysisCaches(game)
      game = g
      const requests = event.data.requests
      for (let i = 0; i < requests.length; i++) {
        const result = computeSummary(g, requests[i], false)
        self.postMessage({ seq, results: [result], done: i + 1 >= requests.length })
      }
      if (!requests.length) self.postMessage({ seq, results: [], done: true })
    } catch (error) { self.postMessage({ seq, error: String(error) }) }
  }
}
