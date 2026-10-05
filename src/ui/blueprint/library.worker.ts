import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { computeSummary, type SummaryRequest } from './librarySummaries'
import { observePerformance } from '../../core/performance'

observePerformance(s => self.postMessage({ performanceMs: s.ms }))

self.onmessage = (event: MessageEvent<{ snapshot: string; requests: SummaryRequest[] }>) => {
  try {
    const g = new Game(deserialize(event.data.snapshot))
    const requests = event.data.requests
    for (let i = 0; i < requests.length; i += 8) {
      self.postMessage({ results: requests.slice(i, i + 8).map(request => computeSummary(g, request)), done: i + 8 >= requests.length })
    }
  } catch (error) { self.postMessage({ error: String(error) }) }
}
