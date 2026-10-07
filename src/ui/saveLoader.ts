import type { GameState } from '../core/economy/types'
import { Game } from '../core/economy/game'
import { deserialize, unpack } from '../core/save/save'
import { saveHeader } from '../core/save/slots'
import { validateSynchronousMigration } from '../core/save/validate'
import { t } from '../i18n'

export const SAVE_LOAD_TIMEOUT_MS = 10_000

/** The synchronous compatibility path is bounded even when Worker construction is denied. */
export function readSaveSynchronously(raw: string): GameState {
  if (raw.trim().startsWith('SW1.')) raw = unpack('SW1.', raw)
  validateSynchronousMigration(JSON.parse(raw))
  saveHeader(raw)
  return new Game(deserialize(raw)).state
}

/** Owns migration workers independently from database writes; a stuck job is never retried on the UI thread. */
export function createSaveLoader() {
  let worker: Worker | undefined, sequence = 0, stopped = false, unavailable = false
  const jobs = new Map<number, { raw: string; resolve: (state: GameState) => void; reject: (error: unknown) => void; timer: ReturnType<typeof setTimeout> }>()
  // Initialization checks the same image several times before clearing recovery bytes.
  const cache = new Map<string, string>()
  const fail = (error: Error, compatibility = false) => {
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = undefined }
    for (const job of jobs.values()) {
      clearTimeout(job.timer)
      if (compatibility) {
        try { job.resolve(readSaveSynchronously(job.raw)) } catch (cause) { job.reject(cause) }
      } else job.reject(error)
    }
    jobs.clear()
  }
  const read = async (raw: string): Promise<GameState> => {
    if (stopped) throw new Error(t('save.load.cancelled'))
    const cached = cache.get(raw)
    if (cached !== undefined) return deserialize(cached)
    if (typeof Worker === 'undefined' || unavailable) return readSaveSynchronously(raw)
    if (!worker) {
      try { worker = new Worker(new URL('./saveLoad.worker.ts', import.meta.url), { type: 'module' }) }
      catch { unavailable = true; return readSaveSynchronously(raw) }
      worker.onmessage = ({ data }: MessageEvent<{ id: number; raw?: string; error?: string }>) => {
        const job = jobs.get(data.id)
        if (!job) return
        clearTimeout(job.timer); jobs.delete(data.id)
        if (data.error || typeof data.raw !== 'string') { job.reject(new Error(data.error ?? 'bad save worker response')); return }
        try {
          const state = deserialize(data.raw)
          cache.set(job.raw, data.raw)
          while (cache.size > 3) cache.delete(cache.keys().next().value!)
          job.resolve(state)
        } catch (error) { job.reject(error) }
      }
      worker.onerror = () => { unavailable = true; fail(new Error('save loading worker failed'), true) }
    }
    return new Promise<GameState>((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => fail(new Error(t('save.load.timeout'))), SAVE_LOAD_TIMEOUT_MS)
      jobs.set(id, { raw, resolve, reject, timer })
      try { worker!.postMessage({ id, raw }) }
      catch { unavailable = true; fail(new Error('save loading worker failed'), true) }
    })
  }
  return { read, cancel() { fail(new Error(t('save.load.cancelled'))) }, dispose() { stopped = true; cache.clear(); fail(new Error(t('save.load.cancelled'))) } }
}

/** Short sessions also protect later slot switches and recovery imports. */
export async function readSaveInBackground(raw: string): Promise<GameState> {
  const loader = createSaveLoader()
  try { return await loader.read(raw) } finally { loader.dispose() }
}

export function readSaveCodeInBackground(code: string): Promise<GameState> {
  if (!code.trim().startsWith('SW1.')) return Promise.reject(new Error('prefix'))
  return readSaveInBackground(code)
}
