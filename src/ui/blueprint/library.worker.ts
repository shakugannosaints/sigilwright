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
    for (let i = 0; i < requests.length; i++) {
      const result = computeSummary(g, requests[i]), points = result.preview!.points
      self.postMessage({ results: [result], done: i + 1 >= requests.length }, { transfer: [points.xy.buffer, points.offsets.buffer, points.ids.buffer] })
    }
  } catch (error) { self.postMessage({ error: String(error) }) }
}
