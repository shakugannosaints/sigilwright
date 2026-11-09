/** This recovery surface must not import React, content, or any save decoder. */
import { clearSiteData, SiteDataClearError } from './clearSiteData'
interface RecoveryHandlers { stop():void; backup():Promise<unknown>; beforeClear?():void }
export const STARTUP_TIMEOUT_MS=30_000
export const GAME_MODULE_TIMEOUT_MS=120_000
export interface StartupGuard {
  readonly failed:boolean
  phase(name:string):void
  ready():void
  fail(error:unknown):void
  attach(handlers:RecoveryHandlers):void
}
const extensionSource=/^(?:chrome-extension|edge-extension|moz-extension|safari-web-extension|ms-browser-extension):\/\//i
/** Attribute only the throwing frame, never an extension URL in an error message
 * or a caller farther down the stack. Error values may come from another realm. */
function isExtensionFailure(error:unknown,filename=''):boolean {
  try {
    if(error!==null&&typeof error==='object'){
      const stack=(error as {stack?:unknown}).stack
      if(typeof stack==='string'){
        const frame=stack.split('\n').find(line=>/^\s*at\s/.test(line)||/^[^\s]*@\S/.test(line))
        if(frame){
          const source=frame.match(/(?:https?|file|blob|chrome-extension|edge-extension|moz-extension|safari-web-extension|ms-browser-extension):\/\/[^\s)]+/i)?.[0]
          // A known game frame wins over an extension filename. Otherwise only
          // an explicit extension filename can disambiguate an anonymous frame.
          return source?extensionSource.test(source):extensionSource.test(filename)
        }
      }
    }
    return extensionSource.test(filename)
  }catch{return false}
}
export function createStartupGuard(timeout=STARTUP_TIMEOUT_MS):StartupGuard {
  let failed=false,mounted=false,erasing=false,slowModule=false,handlers:RecoveryHandlers|undefined
  const started=Date.now(),phases:Array<{name:string;afterMs:number}>=[]
  let backupControl:HTMLButtonElement|undefined,backupNote:HTMLParagraphElement|undefined
  let en=false
  try {en=JSON.parse(localStorage.getItem('sigilwright.settings.v1')??'{}').locale==='en-US'} catch {/* Recovery also works when storage is denied. */}
  const words=en?{
    loading:'Starting the game…',slowLoading:'Game resources are still loading. Keep waiting or reload the page.',moduleTimeout:'Game resource loading timed out after 120 seconds. Reload the page or try another network.',title:'The game could not finish starting',runtimeTitle:'The game stopped unexpectedly',
    help:'Only delete website data when you have no other options. Download a backup first; include diagnostic details and the backup when reporting this problem.',
    clear:'Clear game data',clearWarning:'This feature will permanently delete all your save data',
    clearHelp:'This removes all Sigilwright save slots, browser backups, settings and geometry cache. Other website data and Service Workers are kept. Export backups and close other game tabs first. The page reloads after clearing.',
    clearing:'Clearing game data…',clearWaiting:'Clearing has not finished. A database deletion request is still pending and may complete later. Close other game tabs and wait. Do not import or create saves yet.',
    clearBlocked:'Clearing is incomplete. The pending deletion request has ended; you can retry. Some game data may already have been deleted.',
    clearFailed:'Clearing is incomplete. Some data may already have been deleted. Check browser storage permissions or clear website data in browser settings.',
    retry:'Reload',backup:'Back up original save',diagnostic:'Download diagnostic details',slot:'Save slot',switch:'Reload with this slot',
    unavailable:'The save reader is unavailable. Diagnostic details do not contain your save.',timeout:'Startup timed out. No usable interface appeared within 30 seconds.',
    pending:'Preparing backup…',backupFailed:'Backup failed. Copy the diagnostic details below. Only delete website data when you have no other options.',
  }:{
    loading:'正在启动游戏…',slowLoading:'游戏资源仍在加载，可以继续等待或重新载入页面。',moduleTimeout:'游戏资源加载超时（120 秒），请重新载入或切换网络后重试。',title:'游戏启动未完成',runtimeTitle:'游戏运行中断',
    help:'仅在你没有其他办法时删除网站数据。请先下载备份；反馈时请附上诊断详情与存档备份。',
    clear:'清除游戏数据',clearWarning:'该功能会彻底删除你的所有存档数据',
    clearHelp:'此操作会删除法阵工学的全部存档位、浏览器内备份、设置及几何缓存，保留其他网站数据和 Service Worker。请先导出备份并关闭其他游戏标签页，清除后将重新载入。',
    clearing:'正在清除游戏数据…',clearWaiting:'清理尚未结束：仍有数据库删除请求等待完成，之后仍可能删除该数据库。请关闭其他游戏标签页并等待，待删除请求结束后再导入或新建存档。',
    clearBlocked:'清除未完成，等待中的删除请求已结束，可以重试。部分游戏数据可能已被删除。',
    clearFailed:'清除未完成，部分数据可能已被删除。请检查浏览器存储权限，或在浏览器设置中清除网站数据。',
    retry:'重新载入',backup:'备份原始存档',diagnostic:'下载诊断详情',slot:'存档位',switch:'使用此存档位重新载入',
    unavailable:'存档读取模块尚不可用。诊断详情不包含存档。',timeout:'启动超时，30 秒内未显示可用界面。',
    pending:'正在准备备份…',backupFailed:'备份未完成，请复制下方诊断详情。仅在你没有其他办法时删除网站数据。',
  }
  const panel=document.getElementById('startup-status')??document.body.appendChild(document.createElement('section'))
  panel.id='startup-status';panel.setAttribute('role','status')
  panel.style.cssText='position:fixed;inset:0;z-index:100000;overflow:auto;box-sizing:border-box;padding:clamp(20px,6vw,70px);background:#0b0e1a;color:#eee7d8;font:16px/1.6 system-ui;'
  panel.textContent=words.loading
  const download=(value:unknown,name:string)=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json;charset=utf-8'}))
    const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  const controls:HTMLButtonElement[]=[]
  const button=(label:string,run:()=>void,parent:HTMLElement=panel)=>{
    const b=document.createElement('button');b.textContent=label;b.type='button'
    b.style.cssText='margin:8px 10px 8px 0;padding:10px 16px;border:1px solid #bca577;border-radius:6px;color:#eee7d8;background:#1b2135;cursor:pointer;font:inherit;'
    b.addEventListener('click',run);parent.append(b);controls.push(b);return b
  }
  // A pending download is not a failed renderer. Keep a bounded grace period
  // so a late module can still mount, without starting any save work early.
  let timer=setTimeout(()=>{
    if(!failed&&!mounted&&!handlers&&phases[phases.length-1]?.name==='loading-game-module'){
      slowModule=true;panel.replaceChildren()
      const note=document.createElement('p');note.textContent=words.slowLoading;panel.append(note)
      button(words.retry,()=>location.reload())
      timer=setTimeout(()=>guard.fail(new Error(words.moduleTimeout)),Math.max(0,GAME_MODULE_TIMEOUT_MS-timeout))
    }else guard.fail(new Error(words.timeout))
  },timeout)
  const onError=(event:ErrorEvent|Event)=>{
    if(event instanceof ErrorEvent){
      if(isExtensionFailure(event.error,event.filename))return
      // Cross-origin classic scripts without CORS expose only this opaque
      // browser notice. It cannot identify a game exception; keep native error
      // reporting and the startup watchdog, rather than stopping a healthy app.
      if(event.error==null&&!event.filename&&!event.lineno&&!event.colno&&(event.message==='Script error.'||event.message==='Script error'))return
      // Browser delivery notices defer unfinished layout observations to another
      // frame; they are not thrown callback exceptions. Keep native reporting,
      // but never unmount the game for these two exact notices without a thrown
      // value. Chromium may populate filename with the document URL.
      if(!event.error&&(event.message==='ResizeObserver loop completed with undelivered notifications.'||event.message==='ResizeObserver loop limit exceeded'))return
      guard.fail(event.error??event.message)
    }
    // Hosting services inject optional classic scripts (e.g. Cloudflare analytics).
    // Their resource errors must never stop a healthy game. Dynamic game imports
    // and CSS preload failures already reject the entry's import promise.
    else if(event.target instanceof HTMLScriptElement && event.target.type==='module'){
      try {if(new URL(event.target.src,location.href).origin===location.origin)guard.fail(new Error(`Script load failed: ${event.target.src}`))}catch{/* Ignore unrelated or invalid resource URLs. */}
    }
  }
  const onRejection=(event:PromiseRejectionEvent)=>{if(!isExtensionFailure(event.reason))guard.fail(event.reason)}
  window.addEventListener('error',onError,true);window.addEventListener('unhandledrejection',onRejection)
  const guard:StartupGuard={
    get failed(){return failed},
    phase(name){
      if(failed)return
      if(name==='game-module-loaded'){
        clearTimeout(timer);timer=setTimeout(()=>guard.fail(new Error(words.timeout)),timeout)
        if(slowModule)panel.textContent=words.loading
      }
      if(phases.length<16)phases.push({name,afterMs:Date.now()-started})
    },
    attach(next){handlers=next;guard.phase('runtime-attached');if(erasing)next.beforeClear?.();if(backupControl){backupControl.disabled=erasing;if(backupNote)backupNote.textContent=''};if(failed)next.stop()},
    ready(){if(failed)return;mounted=true;guard.phase('interface-mounted');clearTimeout(timer);panel.hidden=true},
    fail(error){
      if(failed)return
      failed=true;clearTimeout(timer)
      const host=document.getElementById('ui')
      if(host){host.hidden=true;host.inert=true;host.setAttribute('aria-hidden','true')}
      try {handlers?.stop()} catch {/* A broken app cannot break the recovery controls. */}
      console.error('[startup]',error)
      panel.hidden=false;panel.setAttribute('role','alert');panel.replaceChildren()
      const heading=document.createElement('h1');heading.textContent=mounted?words.runtimeTitle:words.title;panel.append(heading)
      const help=document.createElement('p');help.textContent=words.help;panel.append(help)
      const startup={elapsedMs:Date.now()-started,phases,saveReaderAvailable:!!handlers,moduleLoadGraceUsed:slowModule,readyState:document.readyState,resources:[] as unknown[],preloads:[] as unknown[]}
      try {
        const safeUrl=(src:string)=>{const u=new URL(src,location.href);return u.origin+u.pathname}
        startup.resources=performance.getEntriesByType('resource').slice(-32).map(entry=>{const r=entry as PerformanceResourceTiming;return {url:safeUrl(r.name),type:r.initiatorType,durationMs:Math.round(r.duration),transferBytes:r.transferSize}})
        startup.preloads=Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"],link[rel="stylesheet"]')).slice(-24).map(link=>({url:safeUrl(link.href),rel:link.rel,stylesheetAvailable:link.rel==='stylesheet'?!!link.sheet:undefined}))
      }catch{/* Diagnostic APIs must not prevent the recovery panel from appearing. */}
      const diagnostic={at:new Date().toISOString(),url:location.origin+location.pathname,browser:navigator.userAgent,error:error instanceof Error?error.stack??error.message:String(error),startup}
      const details=document.createElement('textarea');details.readOnly=true;details.setAttribute('aria-label',en?'Diagnostic details':'诊断详情');details.value=JSON.stringify(diagnostic,null,2)
      details.style.cssText='display:block;box-sizing:border-box;width:100%;height:180px;padding:12px;background:#111827;color:#eee7d8;border:1px solid #555;font:13px/1.5 monospace;'
      panel.append(details)
      button(words.retry,()=>location.reload())
      button(words.diagnostic,()=>download(diagnostic,`sigilwright-startup-${Date.now()}.json`))
      const note=document.createElement('p');note.setAttribute('role','status')
      const backup=button(words.backup,()=>{
        if(!handlers)return
        backup.disabled=true;note.textContent=words.pending
        let expired=false
        const limit=setTimeout(()=>{expired=true;backup.disabled=false;note.textContent=words.backupFailed},15_000)
        void Promise.resolve().then(()=>handlers!.backup()).then(value=>{if(!expired){download(value,`sigilwright-recovery-${Date.now()}.json`);note.textContent=''}}).catch(()=>{if(!expired)note.textContent=words.backupFailed}).finally(()=>{clearTimeout(limit);if(!expired)backup.disabled=false})
      })
      backupControl=backup;backupNote=note
      backup.disabled=!handlers;if(!handlers)note.textContent=words.unavailable
      panel.append(note)
      const label=document.createElement('label');label.textContent=words.slot+' '
      const select=document.createElement('select');select.setAttribute('aria-label',words.slot)
      for(const id of [1,2,3]){const option=document.createElement('option');option.value=String(id);option.textContent=String(id);select.append(option)}
      try {const id=localStorage.getItem('sigilwright.save.active.v1');select.value=id&&['1','2','3'].includes(id)?id:'1'} catch {/* Keep an explicit choice available. */}
      label.append(select);panel.append(label)
      button(words.switch,()=>{try{localStorage.setItem('sigilwright.save.active.v1',select.value);location.reload()}catch(e){note.textContent=String(e)}})
      const danger=document.createElement('section');danger.style.cssText='border:2px solid #ee8888;background:#351b25;padding:16px;margin-top:24px;border-radius:6px;'
      const warning=document.createElement('strong');warning.textContent=words.clearWarning;warning.style.cssText='display:block;color:#ffaaaa;font-size:20px;';danger.append(warning)
      const clearHelp=document.createElement('p');clearHelp.textContent=words.clearHelp;danger.append(clearHelp);panel.append(danger)
      const clearNote=document.createElement('p');clearNote.setAttribute('role','status')
      const clear=button(words.clear,()=>{
        if(!window.confirm(words.clearWarning+'\n'+words.clearHelp))return
        erasing=true;for(const control of controls)control.disabled=true;select.disabled=true;clearNote.textContent=words.clearing
        void Promise.resolve().then(()=>{handlers?.beforeClear?.();handlers?.stop();return clearSiteData(()=>{clearNote.textContent=words.clearWaiting})}).then(()=>location.reload()).catch(error=>{
          clearNote.textContent=error instanceof SiteDataClearError&&error.blocked?words.clearBlocked:words.clearFailed
          for(const control of controls)control.disabled=false;select.disabled=false;backup.disabled=!handlers
        })
      },danger)
      clear.style.cssText+='border-color:#ee8888;background:#702c3b;font-weight:bold;';danger.append(clearNote)
      heading.tabIndex=-1;heading.focus()
    },
  }
  return guard
}
