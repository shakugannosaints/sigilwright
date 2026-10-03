import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { computeSummary, type SummaryRequest } from './librarySummaries'

self.onmessage = (event: MessageEvent<{ snapshot: string; requests: SummaryRequest[] }>) => {
  try {
    const g = new Game(deserialize(event.data.snapshot))
    self.postMessage({ results: event.data.requests.map(request => computeSummary(g, request)) })
  } catch (error) { self.postMessage({ error: String(error) }) }
}
