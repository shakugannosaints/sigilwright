import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearSiteData, SiteDataClearError } from '../src/ui/clearSiteData'
import { GEOMETRY_CACHE_DATABASE, SAVE_DATABASE, RETIRED_BACKUP_DATABASE } from '../src/core/save/storageNames'

let deleted:string[], local:Map<string,string>, session:Map<string,string>
function storage(values:Map<string,string>){return {get length(){return values.size},key:(index:number)=>[...values.keys()][index]??null,removeItem:vi.fn((key:string)=>values.delete(key))}}
beforeEach(()=>{
  deleted=[];local=new Map([['sigilwright.save.v1','original'],['sigilwright.settings.v1','settings'],['host-login','keep']]);session=new Map([['sigilwright.session','game'],['host-session','keep']])
  vi.stubGlobal('localStorage',storage(local));vi.stubGlobal('sessionStorage',storage(session))
  vi.stubGlobal('indexedDB',{
    databases:vi.fn(async()=>[{name:'host-database'}]),
    deleteDatabase(name:string){
      deleted.push(name)
      const request={onsuccess:()=>{},onerror:()=>{},onblocked:()=>{}}
      queueMicrotask(()=>request.onsuccess());return request
    },
  })
  vi.stubGlobal('caches',{keys:vi.fn(),delete:vi.fn()})
  vi.stubGlobal('navigator',{serviceWorker:{getRegistrations:vi.fn()}})
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})

it('deletes only the three owned databases and game-prefixed keys',async()=>{
  await clearSiteData()
  expect(deleted).toEqual([SAVE_DATABASE,RETIRED_BACKUP_DATABASE,GEOMETRY_CACHE_DATABASE])
  expect([...local]).toEqual([['host-login','keep']]);expect([...session]).toEqual([['host-session','keep']])
  expect(indexedDB.databases).not.toHaveBeenCalled();expect(caches.keys).not.toHaveBeenCalled();expect(caches.delete).not.toHaveBeenCalled()
  expect(navigator.serviceWorker.getRegistrations).not.toHaveBeenCalled()
})
it('does not depend on database enumeration or access to unrelated caches',async()=>{
  indexedDB.databases=vi.fn(()=>{throw new Error('enumeration denied')})
  vi.stubGlobal('caches',undefined)
  await clearSiteData();expect(deleted).toHaveLength(3)
})
it('keeps remaining recovery bytes if a deletion ends in an error',async()=>{
  indexedDB.deleteDatabase=vi.fn(()=>{
    const request={onerror:()=>{}};queueMicrotask(()=>request.onerror());return request as unknown as IDBOpenDBRequest
  })
  await expect(clearSiteData()).rejects.toBeInstanceOf(SiteDataClearError)
  expect(indexedDB.deleteDatabase).toHaveBeenCalledTimes(1);expect(local.get('sigilwright.save.v1')).toBe('original')
})
it.each(['blocked','timeout'])('waits for a terminal event after %s, stops subsequent deletes, and prevents overlapping retries',async mode=>{
  vi.useFakeTimers()
  const request={} as IDBOpenDBRequest,pending=vi.fn(),otherPending=vi.fn(),settled=vi.fn()
  indexedDB.deleteDatabase=vi.fn(()=>request)
  const operation=clearSiteData(pending),failure=expect(operation).rejects.toMatchObject({blocked:true})
  void operation.then(settled,settled)
  await vi.advanceTimersByTimeAsync(0)
  if(mode==='blocked')request.onblocked!(new Event('blocked') as IDBVersionChangeEvent)
  else await vi.advanceTimersByTimeAsync(15_000)
  expect(pending).toHaveBeenCalledOnce();expect(settled).not.toHaveBeenCalled()
  expect(clearSiteData(otherPending)).toBe(operation);expect(otherPending).toHaveBeenCalledOnce()
  expect(indexedDB.deleteDatabase).toHaveBeenCalledTimes(1)
  // The browser may still finish this one request. It must not trigger the next
  // database or erase local recovery bytes after the UI's pending notice.
  request.onsuccess!(new Event('success'));await failure
  expect(indexedDB.deleteDatabase).toHaveBeenCalledTimes(1);expect(local.get('sigilwright.save.v1')).toBe('original')
  const late=[...local];await vi.advanceTimersByTimeAsync(30_000);expect([...local]).toEqual(late)
  indexedDB.deleteDatabase=vi.fn(name=>{
    deleted.push(name);const next={onsuccess:()=>{}};queueMicrotask(()=>next.onsuccess());return next as unknown as IDBOpenDBRequest
  })
  const retry=clearSiteData();await vi.advanceTimersByTimeAsync(0);await retry
  expect(indexedDB.deleteDatabase).toHaveBeenCalledTimes(3);expect(local.has('sigilwright.save.v1')).toBe(false)
})
it('does not start new deletes after a blocked request ultimately errors',async()=>{
  const request={} as IDBOpenDBRequest,pending=vi.fn()
  indexedDB.deleteDatabase=vi.fn(()=>request)
  const result=clearSiteData(pending),failure=expect(result).rejects.toBeInstanceOf(SiteDataClearError)
  await Promise.resolve();request.onblocked!(new Event('blocked') as IDBVersionChangeEvent);request.onerror!(new Event('error'));await failure
  expect(pending).toHaveBeenCalledOnce();expect(indexedDB.deleteDatabase).toHaveBeenCalledTimes(1)
  expect(local.has('sigilwright.save.v1')).toBe(true)
})
it('reports local storage denial without clearing unrelated keys',async()=>{
  vi.stubGlobal('indexedDB',undefined)
  vi.mocked(localStorage.removeItem).mockImplementation(()=>{throw new Error('denied')})
  await expect(clearSiteData()).rejects.toBeInstanceOf(SiteDataClearError)
  expect(session.get('host-session')).toBe('keep')
})
