import { GEOMETRY_CACHE_DATABASE } from '../core/save/storageNames'

/** Optional presentation and geometry records, separate from all player saves. */
export function geometryCacheRecord(key: string, write?: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let db: IDBDatabase | undefined, tx: IDBTransaction | undefined, done = false
    const finish = (error?: unknown, value?: unknown) => {
      if (done) return
      done = true
      clearTimeout(timer)
      db?.close()
      if (error) reject(error)
      else resolve(value)
    }
    const timer = setTimeout(() => {
      try { tx?.abort() } catch { /* Already complete. */ }
      finish(new Error('Geometry cache storage timeout'))
    }, 1000)
    try {
      const open = indexedDB.open(GEOMETRY_CACHE_DATABASE, 1)
      open.onupgradeneeded = () => open.result.createObjectStore('facts')
      open.onerror = () => finish(open.error)
      open.onblocked = () => finish(new Error('Geometry cache storage blocked'))
      open.onsuccess = () => {
        db = open.result
        if (done) { db.close(); return }
        try {
          db.onversionchange = () => db?.close()
          tx = db.transaction('facts', write ? 'readwrite' : 'readonly')
          const store = tx.objectStore('facts')
          const request = write ? store.put(write, key) : store.get(key)
          let value: unknown
          request.onsuccess = () => { value = request.result }
          tx.oncomplete = () => finish(undefined, value)
          tx.onabort = () => finish(tx?.error ?? new Error('Geometry cache transaction aborted'))
          tx.onerror = () => finish(tx?.error ?? new Error('Geometry cache transaction failed'))
        } catch (error) { finish(error) }
      }
    } catch (error) { finish(error) }
  })
}
