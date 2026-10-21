import { RETIRED_BACKUP_DATABASE, SAVE_DATABASE } from '../core/save/storageNames'

/** No React, game runtime or save decoder: usable even when startup imports fail. */
export class SiteDataClearError extends Error {
  constructor(readonly blocked: boolean) { super(blocked ? 'site storage blocked' : 'site storage clear failed') }
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    const timer = setTimeout(() => reject(new SiteDataClearError(true)), 10_000)
    request.onsuccess = () => { clearTimeout(timer); resolve() }
    request.onerror = () => { clearTimeout(timer); reject(new SiteDataClearError(false)) }
    request.onblocked = () => { clearTimeout(timer); reject(new SiteDataClearError(true)) }
  })
}

/** The caller obtains confirmation and stops every save writer before invoking this. */
export async function clearSiteData(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      clearStorage(),
      new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new SiteDataClearError(false)), 15_000) }),
    ])
  } finally { clearTimeout(timer) }
}

async function clearStorage(): Promise<void> {
  const jobs: Promise<unknown>[] = []
  const attempt = (run: () => unknown) => jobs.push(Promise.resolve().then(run))
  attempt(async () => {
    if (typeof indexedDB === 'undefined') return
    const names = new Set([SAVE_DATABASE, RETIRED_BACKUP_DATABASE])
    if (typeof indexedDB.databases === 'function') {
      // Some browsers prohibit enumeration but still permit deletion by known name.
      try { for (const db of await indexedDB.databases()) if (db.name) names.add(db.name) } catch { /* Known game stores remain covered. */ }
    }
    const results = await Promise.allSettled([...names].map(deleteDatabase))
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (failed.length) throw new SiteDataClearError(failed.some(r => r.reason instanceof SiteDataClearError && r.reason.blocked))
  })
  attempt(async () => {
    if (typeof caches !== 'undefined') await Promise.all((await caches.keys()).map(key => caches.delete(key)))
  })
  attempt(async () => {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker) await Promise.all((await navigator.serviceWorker.getRegistrations()).map(registration => registration.unregister()))
  })
  // Preserve local recovery bytes until asynchronous stores have settled.
  const results = await Promise.allSettled(jobs)
  if (results.some(r => r.status === 'rejected')) {
    throw new SiteDataClearError(results.some(r => r.status === 'rejected' && r.reason instanceof SiteDataClearError && r.reason.blocked))
  }
  try { localStorage.clear(); sessionStorage.clear() } catch { throw new SiteDataClearError(false) }
}
