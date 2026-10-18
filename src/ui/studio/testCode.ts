import { Game } from '../../core/economy/game'
import { restoreSaveSnapshot, serialize } from '../../core/save/save'
import { adoptShellCaches, unpackShell, type ShellDisplay, type ShellPayload } from '../shell/shellPreview'

export interface TestCodeRequest { raw: string; now: number }
export interface TestCodeReply { raw?: string; seed?: ShellPayload; error?: string }
/** A cancelled, failed, switched-save or edited input cannot install a prepared preset. */
export async function prepareTestCode(g: Game, signal?: AbortSignal, current: () => boolean = () => true): Promise<boolean> {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  const owner = g.state, raw = serialize(owner)
  const reply = await new Promise<TestCodeReply>((resolve, reject) => {
    let worker: Worker | undefined, timer: ReturnType<typeof setTimeout> | undefined, settled = false
    const finish = (error?: unknown, value?: TestCodeReply) => {
      if (settled) return
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel)
      worker?.terminate()
      if (error) reject(error); else resolve(value!)
    }
    const cancel = () => finish(new DOMException('Cancelled', 'AbortError'))
    try {
      // No synchronous retry after a Worker failure. The core synchronous API
      // remains for environments that never offered Worker support.
      worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'testCode' })
      worker.onmessage = ({ data }: MessageEvent<TestCodeReply>) => data.error || typeof data.raw !== 'string'
        ? finish(new Error(data.error ?? 'Invalid test preparation')) : finish(undefined, data)
      worker.onerror = () => finish(new Error('Test preparation failed'))
      worker.onmessageerror = () => finish(new Error('Invalid test preparation message'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => finish(new Error('Test preparation timed out')), 60_000)
      worker.postMessage({ raw, now: Date.now() } satisfies TestCodeRequest)
    } catch (error) { finish(error) }
  })
  if (signal?.aborted || !current() || g.state !== owner || serialize(owner) !== raw) return false
  const staged = new Game()
  staged.state = restoreSaveSnapshot(reply.raw!); staged.invalidate()
  const ending = !owner.flags.ending && staged.state.flags.ending
  if (reply.seed) adoptShellCaches(staged, unpackShell<ShellDisplay>(reply.seed))
  g.state = staged.state; g.invalidate()
  g.reuseAnalysisCaches(staged)
  for (const row of staged.productionCacheEntries()) g.rememberProductionCache(row)
  if (ending) g.bus.emit('ending', { at: g.state.life.playTime })
  g.bus.emit('change', undefined)
  return true
}
