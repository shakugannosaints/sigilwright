import '../../content'
import { sliceSteps } from '../../core/steps'
import { recommendationGame, recommendSigils } from './recommendationEngine'
import type { RecommendationReply, RecommendationRequest } from './recommendationClient'

export function installRecommendationWorker() {
  let busy = false
  const reply = (data: RecommendationReply) => self.postMessage(data)
  self.onmessage = async ({ data }: MessageEvent<RecommendationRequest>) => {
    if (busy) return
    busy = true
    try {
      const g = recommendationGame(data.snapshot)
      let reported = performance.now()
      const result = await sliceSteps(recommendSigils(g, data.target, tested => {
        if (performance.now() - reported >= 150) { reply({ tested }); reported = performance.now() }
      }), () => true)
      if (result) reply({ result: result.value })
    } catch { reply({ error: true }) }
  }
}
