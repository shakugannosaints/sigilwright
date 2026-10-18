import '../content'
import { OnlinePreparationEngine, type OnlinePreparationRequest } from './onlinePreparation'
export function installOnlinePreparationWorker() {
  const engine = new OnlinePreparationEngine()
  self.onmessage = ({ data }: MessageEvent<OnlinePreparationRequest>) => {
    try { self.postMessage(engine.prepare(data)) }
    catch (error) { self.postMessage({ id: data.id, error: String(error) }) }
  }
}
