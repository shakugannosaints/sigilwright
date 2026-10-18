import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize, serialize } from '../../core/save/save'
import { executeTestCode } from '../../content/testing/cheats'
import { packShell, shellTransfers, type ShellPayload } from '../shell/shellPreview'
import { packPreview } from './preview'
import type { TestCodeRequest, TestCodeReply } from './testCode'

export function computeTestCode(request: TestCodeRequest): TestCodeReply {
  if (!Number.isFinite(request.now)) throw new Error('Invalid preparation time')
  const realDate = Date.now
  Date.now = () => request.now
  try {
    const g = new Game(deserialize(request.raw))
    executeTestCode(g, 'whosyourdaddy')
    void g.produce
    const geometry = g.geometryCacheEntries().map(({ analysis, ...row }) => ({ ...row, preview: packPreview(0, analysis) }))
    const seed: ShellPayload = { display: packShell({ production: g.productionCacheEntries(), processing: g.processingCacheEntries() }), geometry }
    return { raw: serialize(g.state), seed }
  } finally { Date.now = realDate }
}
export function installTestCodeWorker() {
  self.onmessage = ({ data }: MessageEvent<TestCodeRequest>) => {
    try { const reply = computeTestCode(data); self.postMessage(reply, { transfer: reply.seed ? shellTransfers(reply.seed) : [] }) }
    catch (error) { self.postMessage({ error: String(error) }) }
  }
}
