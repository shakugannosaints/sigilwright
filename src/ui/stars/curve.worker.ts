import '../../content'
import { Game, type CurveScoreRequest } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'

export function installCurveWorker() {
  self.onmessage = ({ data }: MessageEvent<{ snapshot: string; requests: CurveScoreRequest[] }>) => {
    try {
      const g = new Game(deserialize(data.snapshot))
      for (const request of data.requests) {
        const quality = g.curveQuality(g.state.designs[request.id].doc)
        self.postMessage({ result: { ...request, q: quality.eligible ? quality.contribution : 0, quality } })
      }
      self.postMessage({ done: true })
    } catch (error) { self.postMessage({ error: String(error) }) }
  }
}
