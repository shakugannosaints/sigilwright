import { GEOMETRY_CACHE_DATABASE, RETIRED_BACKUP_DATABASE, SAVE_DATABASE } from '../core/save/storageNames'

/** No React, game runtime or save decoder: usable even when startup imports fail. */
export class SiteDataClearError extends Error {
  constructor(readonly blocked: boolean) { super(blocked ? 'game storage clear interrupted' : 'game storage clear failed') }
}

interface Clearing { result: Promise<void>; waiting: boolean; listeners: Set<()=>void> }
let active: Clearing | undefined

/** The caller confirms and stops all writers. A blocked/timed-out deletion cannot
 * be cancelled: keep controls locked until its terminal event, and never start
 * another deletion after the interruption. */
export function clearSiteData(onPending?:()=>void): Promise<void> {
  if(active){
    if(onPending){active.listeners.add(onPending);if(active.waiting)onPending()}
    return active.result
  }
  const state:Clearing={result:Promise.resolve(),waiting:false,listeners:new Set(onPending?[onPending]:[])}
  active=state
  state.result=Promise.resolve().then(()=>clearStorage(()=>{
    state.waiting=true
    for(const listener of state.listeners){try{listener()}catch{/* UI cannot change deletion state. */}}
  })).finally(()=>{active=undefined})
  return state.result
}

async function clearStorage(onPending:()=>void): Promise<void> {
  let interrupted=false
  const interrupt=()=>{if(!interrupted){interrupted=true;onPending()}}
  const timer=setTimeout(interrupt,15_000)
  const check=()=>{if(interrupted)throw new SiteDataClearError(true)}
  try {
    if(typeof indexedDB!=='undefined')for(const name of [SAVE_DATABASE,RETIRED_BACKUP_DATABASE,GEOMETRY_CACHE_DATABASE]){
      check()
      await new Promise<void>((resolve,reject)=>{
        const request=indexedDB.deleteDatabase(name)
        request.onsuccess=()=>resolve()
        request.onerror=()=>reject(new SiteDataClearError(false))
        // onblocked is not terminal. The browser can still delete the database
        // when its last connection closes; never claim cancellation.
        request.onblocked=interrupt
      })
      check()
    }
    // Only game-owned keys. The game owns no Cache Storage or Service Workers;
    // leave those origin-wide resources and unknown databases untouched.
    for(const storage of [localStorage,sessionStorage]){
      check()
      const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter((key):key is string=>!!key&&key.startsWith('sigilwright.'))
      for(const key of keys){check();storage.removeItem(key)}
    }
  }catch(error){throw error instanceof SiteDataClearError?error:new SiteDataClearError(false)}
  finally{clearTimeout(timer)}
}
