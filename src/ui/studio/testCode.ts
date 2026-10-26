import { Game } from '../../core/economy/game'
import { restoreSaveSnapshot, serialize } from '../../core/save/save'
import { adoptShellCaches, unpackShell, type ShellDisplay, type ShellPayload } from '../shell/shellPreview'

export type PreparedTestCode = 'whosyourdaddy' | 'fkxqsvivo50'
export interface TestCodeRequest { raw: string; now: number; code?: PreparedTestCode }
export interface TestCodeReply { raw?: string; seed?: ShellPayload; error?: string }
/** A cancelled, failed, switched-save or edited input cannot install a prepared preset. */
export async function prepareTestCode(g: Game, signal?: AbortSignal, current: () => boolean = () => true, code: PreparedTestCode = 'whosyourdaddy'): Promise<boolean> {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  const owner = g.state, raw = serialize(owner)
  // Autosave may refresh this checkpoint while the ordinary clock is held.
  const input = serialize({ ...owner, lastSeen: 0 })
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
      worker.onmessage = ({ data }: MessageEvent<TestCodeReply | null | undefined>) => {
        if (settled) return
        if (!data || typeof data !== 'object' || data.error || typeof data.raw !== 'string')
          finish(new Error(typeof data?.error === 'string' ? data.error : 'Invalid test preparation'))
        else finish(undefined, data)
      }
      worker.onerror = event => { event?.preventDefault(); finish(new Error('Test preparation failed')) }
      worker.onmessageerror = () => finish(new Error('Invalid test preparation message'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => finish(new Error('Test preparation timed out')), 60_000)
      worker.postMessage({ raw, now: Date.now(), code } satisfies TestCodeRequest)
    } catch (error) { finish(error) }
  })
  if (signal?.aborted || !current() || g.state !== owner || serialize({ ...owner, lastSeen: 0 }) !== input) return false
  const staged = new Game()
  staged.state = restoreSaveSnapshot(reply.raw!); staged.invalidate()
  staged.state.lastSeen = owner.lastSeen
  const ending = !owner.flags.ending && staged.state.flags.ending
  if (reply.seed) adoptShellCaches(staged, unpackShell<ShellDisplay>(reply.seed))
  g.state = staged.state; g.invalidate()
  g.reuseAnalysisCaches(staged)
  for (const row of staged.productionCacheEntries()) g.rememberProductionCache(row)
  if (ending) g.bus.emit('ending', { at: g.state.life.playTime })
  g.bus.emit('change', undefined)
  return true
}
