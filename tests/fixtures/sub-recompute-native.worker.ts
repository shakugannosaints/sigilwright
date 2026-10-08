// Test-only observer around the actual product Workers. Original rule returns,
// message payloads and transferable buffers are preserved.
import '../../src/content'
import { R } from '../../src/core/registry'

let bodySolves = 0, callBodySolves = 0, solveCalls = 0
const original = R.rules.must('core.tri').evaluate
R.rules.must('core.tri').evaluate = (features, context) => {
  solveCalls++
  if (features.shapes.filter(s => s.prim === 'tri').length >= 48) { bodySolves++; callBodySolves++ }
  return original(features, context)
}
const startupMessages: MessageEvent[] = []
self.addEventListener('message', event => {
  callBodySolves = 0
  if (!self.onmessage) startupMessages.push(event)
})
const post = self.postMessage.bind(self)
self.postMessage = ((message: any, options?: any) => post({ ...message,
  diagnostic: { bodySolves, callBodySolves, solveCalls } }, options)) as typeof self.postMessage
const target = new URL(import.meta.url).searchParams.get('target')
if (target === 'analysis') (await import('../../src/ui/studio/analysis.worker')).installAnalysisWorker()
else if (target === 'economy') (await import('../../src/ui/studio/economy.worker')).installEconomyWorker()
else if (target === 'library') (await import('../../src/ui/blueprint/library.worker')).installLibraryWorker()
else if (target === 'hints') (await import('../../src/ui/studio/hints.worker')).installHintsWorker()
else throw new Error('Unknown diagnostic Worker')
// The observer's dynamic import can yield before the product handler exists.
// Replay only those startup messages, preserving the normal Worker order.
for (const event of startupMessages) { callBodySolves = 0; self.onmessage?.call(self, event) }
