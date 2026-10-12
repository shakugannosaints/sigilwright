import { expect, it, vi } from 'vitest'
import { BitmapJobs, BitmapPool, type Bitmap } from '../src/ui/sigil/bitmap'

const bitmap: Bitmap = { href: 'data:image/png;base64,red', span: 1, pixels: 4 }
it('shares an in-flight image and keeps another subscriber alive after cancellation', async () => {
  const pool = new BitmapPool(), jobs = new BitmapJobs(pool)
  let done!: (value: Bitmap) => void, signal!: AbortSignal
  const render = vi.fn((s: AbortSignal) => { signal = s; return new Promise<Bitmap>(resolve => { done = resolve }) })
  const abort = new AbortController()
  const first = jobs.get('same', render, abort.signal), rejected = expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const second = jobs.get('same', render)
  await Promise.resolve(); expect(render).toHaveBeenCalledOnce()
  abort.abort(); await rejected; expect(signal.aborted).toBe(false)
  done(bitmap); expect(await second).toBe(bitmap); expect(pool.get('same')).toBe(bitmap)
  expect(await jobs.get('same', render)).toBe(bitmap); expect(render).toHaveBeenCalledOnce()
})
it('cancels the last subscriber and does not let stale completion poison a new job', async () => {
  const pool = new BitmapPool(), jobs = new BitmapJobs(pool), abort = new AbortController()
  let oldDone!: (value: Bitmap) => void, freshDone!: (value: Bitmap) => void, signal!: AbortSignal
  const first = jobs.get('edit', s => { signal = s; return new Promise(resolve => { oldDone = resolve }) }, abort.signal)
  const rejected = expect(first).rejects.toMatchObject({ name: 'AbortError' })
  await Promise.resolve(); abort.abort(); await rejected; expect(signal.aborted).toBe(true)
  const next = jobs.get('edit', () => new Promise(resolve => { freshDone = resolve }))
  await Promise.resolve(); oldDone({ ...bitmap, href: 'old' }); await Promise.resolve()
  expect(pool.get('edit')).toBeUndefined()
  freshDone(bitmap); expect(await next).toBe(bitmap); expect(pool.get('edit')).toBe(bitmap)
})
it('does not cache failed jobs and permits a retry', async () => {
  const pool = new BitmapPool(), jobs = new BitmapJobs(pool)
  await expect(jobs.get('failed', async () => { throw new Error('decode') })).rejects.toThrow('decode')
  expect(pool.size).toBe(0); expect(await jobs.get('failed', async () => bitmap)).toBe(bitmap)
})
it('rejects an already cancelled subscriber without starting work', async () => {
  const jobs = new BitmapJobs(new BitmapPool()), abort = new AbortController(), render = vi.fn(async () => bitmap)
  abort.abort(); await expect(jobs.get('cancelled', render, abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(render).not.toHaveBeenCalled()
})
