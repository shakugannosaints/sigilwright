import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearSiteData, SiteDataClearError } from '../src/ui/clearSiteData'
import { SAVE_DATABASE, RETIRED_BACKUP_DATABASE } from '../src/core/save/storageNames'

let deleted: string[], events: string[], localClear: ReturnType<typeof vi.fn>, sessionClear: ReturnType<typeof vi.fn>
beforeEach(() => {
  deleted = []; events = []
  localClear = vi.fn(() => { events.push('local') }); sessionClear = vi.fn(() => { events.push('session') })
  vi.stubGlobal('localStorage', { clear: localClear }); vi.stubGlobal('sessionStorage', { clear: sessionClear })
  vi.stubGlobal('indexedDB', {
    databases: async () => [{ name: SAVE_DATABASE }, { name: 'old-game-database' }],
    deleteDatabase(name: string) {
      deleted.push(name)
      const request = { onsuccess: () => {}, onerror: () => {}, onblocked: () => {} }
      queueMicrotask(() => { events.push('db'); request.onsuccess() })
      return request
    },
  })
  vi.stubGlobal('caches', { keys: async () => ['game-cache'], delete: vi.fn(async () => { events.push('cache'); return true }) })
  vi.stubGlobal('navigator', { serviceWorker: { getRegistrations: async () => [{ unregister: async () => { events.push('worker'); return true } }] } })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('clears all save databases, migration backups, caches, workers and both storage areas', async () => {
  await clearSiteData()
  expect(deleted.sort()).toEqual([SAVE_DATABASE, RETIRED_BACKUP_DATABASE, 'old-game-database'].sort())
  expect(events).toContain('cache'); expect(events).toContain('worker')
  expect(events.slice(-2)).toEqual(['local', 'session'])
  expect(localClear).toHaveBeenCalledOnce(); expect(sessionClear).toHaveBeenCalledOnce()
})
it('still clears known stores when database enumeration is denied', async () => {
  indexedDB.databases = vi.fn().mockRejectedValue(new Error('enumeration denied'))
  await clearSiteData()
  expect(deleted.sort()).toEqual([SAVE_DATABASE, RETIRED_BACKUP_DATABASE].sort())
})
it('reports a blocked database and retains local recovery bytes instead of claiming success', async () => {
  indexedDB.deleteDatabase = vi.fn(() => {
    const request = { onblocked: () => {} }; queueMicrotask(() => request.onblocked())
    return request as unknown as IDBOpenDBRequest
  })
  await expect(clearSiteData()).rejects.toMatchObject({ blocked: true })
  expect(localClear).not.toHaveBeenCalled(); expect(sessionClear).not.toHaveBeenCalled()
})
it('reports storage permission failures and keeps the remaining local backup available', async () => {
  vi.stubGlobal('caches', { keys: async () => { throw new Error('denied') } })
  await expect(clearSiteData()).rejects.toBeInstanceOf(SiteDataClearError)
  expect(localClear).not.toHaveBeenCalled()
})
it('bounds a database deletion that never replies', async () => {
  vi.useFakeTimers()
  indexedDB.deleteDatabase = vi.fn(() => ({} as IDBOpenDBRequest))
  const failed = expect(clearSiteData()).rejects.toMatchObject({ blocked: true })
  await vi.advanceTimersByTimeAsync(10_000); await failed
  expect(localClear).not.toHaveBeenCalled()
})
