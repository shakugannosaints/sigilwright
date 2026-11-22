/** This recovery surface must not import React, content, or any save decoder. */
import { clearSiteData, SiteDataClearError } from './clearSiteData'
import { createStartupDiagnostics, diagnosticUrl } from './startupDiagnostics'
import { createStartupPresentation } from './startupPresentation'
import { APP_VERSION } from './about'
import { desktop } from './desktop'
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
  const phases:Array<{name:string;afterMs:number}>=[]
  const observations=createStartupDiagnostics()
  let failureReport:ReturnType<typeof observations.snapshot>['errors'][number]|undefined
  let observedFailure=false,settings:Record<string,unknown>={}
  let backupControl:HTMLButtonElement|undefined,backupNote:HTMLParagraphElement|undefined
  let en=false
  try {settings=JSON.parse(localStorage.getItem('sigilwright.settings.v1')??'{}')??{};en=settings.locale==='en-US'} catch(error){observations.record(error,'settings-read',undefined,'settings-unavailable')}
  const words=en?{
    loading:'Starting the game…',slowLoading:'Game resources are still loading. Keep waiting or reload the page.',moduleTimeout:'Game resource loading timed out after 120 seconds. Reload the page or try another network.',title:'The game could not finish starting',runtimeTitle:'The game stopped unexpectedly',
    help:'Download a save backup and diagnostic details when reporting this problem.',resourceHelp:'Reload the page or try another network. Include diagnostic details when reporting the problem.',advanced:'Advanced recovery',manual:'The download could not start. Copy the diagnostic details below.',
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
    help:'请先下载存档备份，反馈时附上诊断详情与备份。',resourceHelp:'可以重新载入或切换网络，反馈时请附上诊断详情。',advanced:'高级恢复',manual:'下载未能发起，请复制下方诊断详情。',
    clear:'清除游戏数据',clearWarning:'该功能会彻底删除你的所有存档数据',
    clearHelp:'此操作会删除法阵工学的全部存档位、浏览器内备份、设置及几何缓存，保留其他网站数据和 Service Worker。请先导出备份并关闭其他游戏标签页，清除后将重新载入。',
    clearing:'正在清除游戏数据…',clearWaiting:'清理尚未结束：仍有数据库删除请求等待完成，之后仍可能删除该数据库。请关闭其他游戏标签页并等待，待删除请求结束后再导入或新建存档。',
    clearBlocked:'清除未完成，等待中的删除请求已结束，可以重试。部分游戏数据可能已被删除。',
    clearFailed:'清除未完成，部分数据可能已被删除。请检查浏览器存储权限，或在浏览器设置中清除网站数据。',
    retry:'重新载入',backup:'备份原始存档',diagnostic:'下载诊断详情',slot:'存档位',switch:'使用此存档位重新载入',
    unavailable:'存档读取模块尚不可用。诊断详情不包含存档。',timeout:'启动超时，30 秒内未显示可用界面。',
    pending:'正在准备备份…',backupFailed:'备份未完成，请复制下方诊断详情。仅在你没有其他办法时删除网站数据。',
  }
  if (desktop) Object.assign(words, en ? {
    slowLoading:'The game is still starting.', moduleTimeout:'The game could not load its local resources.',
    resourceHelp:'Try starting the game again. Save the diagnostic report if the error persists.',
    retry:'Retry startup', switch:'Restart with this slot', diagnostic:'Save diagnostic report',
    clear:'Reset local game data', clearHelp:'This deletes every local save slot, local backup, setting and geometry cache for Sigilwright. Export your backups first.',
    clearWaiting:'A local database deletion is pending. Wait for it to finish before importing or creating saves.',
    clearFailed:'The reset did not finish. Check that the game can write to its local data folder.',
    backupFailed:'The backup could not be prepared. Copy the diagnostic details below.',
  } : {
    slowLoading:'游戏仍在启动。', moduleTimeout:'无法加载本地游戏资源。',
    resourceHelp:'请重试启动。如果问题持续，请保存诊断报告。',
    retry:'重试启动', switch:'使用此存档位重启', diagnostic:'保存诊断报告',
    clear:'重置本机游戏数据', clearHelp:'此操作会删除法阵工学的全部本机存档位、备份、设置和几何缓存。请先导出备份。',
    clearWaiting:'本机数据仍在清理。请等待完成后再导入或新建存档。',
    clearFailed:'重置未完成。请检查游戏能否写入本机数据目录。',
    backupFailed:'备份未完成，请复制下方诊断详情。',
  })
  const panel=document.getElementById('startup-status')??document.body.appendChild(document.createElement('section'))
  panel.id='startup-status'
  const fontScale=typeof settings.fontScale==='number'&&Number.isFinite(settings.fontScale)?settings.fontScale:1
  const presentation=createStartupPresentation(panel,en?'en':'zh',fontScale,settings.reduceMotion===true)
  let surface:HTMLElement=presentation.footer
  const update=()=>{if(!failed&&!mounted&&!document.hidden)presentation.update(phases[phases.length-1]?.name??'',observations.assets(),observations.elapsedMs(),slowModule)}
  update()
  const visualTimer=setInterval(update,1000)
  const download=(value:unknown,name:string)=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json;charset=utf-8'}))
    try{const a=document.createElement('a');a.href=url;a.download=name;a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
  }
  const controls:HTMLButtonElement[]=[]
  const button=(label:string,run:()=>void,parent:HTMLElement=surface)=>{
    const b=document.createElement('button');b.textContent=label;b.type='button'
    b.className='startup-button'
    b.addEventListener('click',run);parent.append(b);controls.push(b);return b
  }
  const makeDiagnostic=()=>{
    const extra=observations.snapshot()
    const capturedAfterMs=observations.elapsedMs(),elapsedMs=failed?(failureReport?.atMs??capturedAfterMs):capturedAfterMs
    const startup={elapsedMs,capturedAfterMs,phases:phases.map((phase,i)=>({...phase,durationMs:Math.max(0,(phases[i+1]?.afterMs??elapsedMs)-phase.afterMs)})),
      saveReaderAvailable:!!handlers,moduleLoadGraceUsed:slowModule,moduleLoadTimeoutMs:GAME_MODULE_TIMEOUT_MS,mountTimeoutMs:timeout,interfaceMounted:mounted,readyState:document.readyState,
      resources:[...extra.assets,...extra.otherResources].filter(a=>a.confirmedBy==='resource-timing').map(a=>({...a,type:a.kind})),
      preloads:extra.assets.filter(a=>a.kind!=='script').map(a=>({url:a.url,rel:a.kind,state:a.state,stylesheetAvailable:a.kind==='stylesheet'?a.state==='loaded':undefined})),...extra}
    return {format:'sigilwright-startup-v2',version:APP_VERSION,at:new Date().toISOString(),url:diagnosticUrl(location.href),browser:navigator.userAgent,status:failed?'failed':mounted?'ready':'loading',
      error:failed?(failureReport?.stack??failureReport?.message??'Unknown failure'):undefined,failure:failureReport,startup}
  }
  const reportControls=()=>{
    const report=document.createElement('details');report.className='startup-report'
    const summary=document.createElement('summary');summary.textContent=en?'Diagnostic details':'诊断详情'
    const text=document.createElement('textarea');text.readOnly=true;text.setAttribute('aria-label',summary.textContent)
    report.append(summary,text);surface.append(report)
    const refresh=()=>{text.value=JSON.stringify(makeDiagnostic(),null,2)}
    report.addEventListener('toggle',()=>{if(report.open)refresh()});refresh()
    const note=document.createElement('p');note.className='startup-footnote';note.hidden=true;surface.append(note)
    const control=button(words.diagnostic,()=>{
      try{download(makeDiagnostic(),`sigilwright-startup-${Date.now()}.json`)}
      catch{refresh();report.open=true;note.hidden=false;note.textContent=words.manual;text.focus();text.select()}
    });control.className+=' primary'
    return {report,text}
  }
  button(words.retry,()=>location.reload())
  reportControls()
  window.addEventListener('load',observations.resourceEvent,true)
  window.addEventListener('securitypolicyviolation',observations.policyViolation)
  // A pending download is not a failed renderer. Keep a bounded grace period
  // so a late module can still mount, without starting any save work early.
  let timer=setTimeout(()=>{
    if(!failed&&!mounted&&!handlers&&phases[phases.length-1]?.name==='loading-game-module'){
      slowModule=true;update()
      timer=setTimeout(()=>guard.fail(new Error(words.moduleTimeout)),Math.max(0,GAME_MODULE_TIMEOUT_MS-timeout))
    }else guard.fail(new Error(words.timeout))
  },timeout)
  const onError=(event:ErrorEvent|Event)=>{
    observations.resourceEvent(event)
    if(event instanceof ErrorEvent){
      if(isExtensionFailure(event.error,event.filename)){observations.record(event.error??event.message,'window-error',event,'browser-extension');return}
      // Cross-origin classic scripts without CORS expose only this opaque
      // browser notice. It cannot identify a game exception; keep native error
      // reporting and the startup watchdog, rather than stopping a healthy app.
      if(event.error==null&&!event.filename&&!event.lineno&&!event.colno&&(event.message==='Script error.'||event.message==='Script error')){observations.record(event.message,'window-error',event,'opaque-cross-origin');return}
      // Browser delivery notices defer unfinished layout observations to another
      // frame; they are not thrown callback exceptions. Keep native reporting,
      // but never unmount the game for these two exact notices without a thrown
      // value. Chromium may populate filename with the document URL.
      if(!event.error&&(event.message==='ResizeObserver loop completed with undelivered notifications.'||event.message==='ResizeObserver loop limit exceeded')){observations.record(event.message,'window-error',event,'resize-observer-delivery');return}
      observations.record(event.error??event.message,'window-error',event);observedFailure=true
      try{guard.fail(event.error??event.message)}finally{observedFailure=false}
    }
    // Hosting services inject optional classic scripts (e.g. Cloudflare analytics).
    // Their resource errors must never stop a healthy game. Dynamic game imports
    // and CSS preload failures already reject the entry's import promise.
    else if(event.target instanceof HTMLScriptElement && event.target.type==='module'){
      try {if(new URL(event.target.src,location.href).origin===location.origin)guard.fail(new Error(`Script load failed: ${event.target.src}`))}catch{/* Ignore unrelated or invalid resource URLs. */}
    }else {
      const target=event.target as {src?:string;href?:string}|null,src=target?.src||target?.href
      if(src)observations.record(`Resource request failed: ${src}`,'resource-error',undefined,'optional-or-preload-resource')
    }
  }
  const onRejection=(event:PromiseRejectionEvent)=>{
    if(isExtensionFailure(event.reason)){observations.record(event.reason,'promise-rejection',undefined,'browser-extension');return}
    observations.record(event.reason,'promise-rejection');observedFailure=true
    try{guard.fail(event.reason)}finally{observedFailure=false}
  }
  window.addEventListener('error',onError,true);window.addEventListener('unhandledrejection',onRejection)
  const guard:StartupGuard={
    get failed(){return failed},
    phase(name){
      if(failed)return
      if(name==='game-module-loaded'){
        clearTimeout(timer);timer=setTimeout(()=>guard.fail(new Error(words.timeout)),timeout)
      }
      if(phases.length<16)phases.push({name,afterMs:observations.elapsedMs()})
      update()
    },
    attach(next){handlers=next;guard.phase('runtime-attached');if(erasing)next.beforeClear?.();if(backupControl){backupControl.disabled=erasing;if(backupNote)backupNote.textContent=''};if(failed)next.stop()},
    ready(){if(failed)return;guard.phase('interface-mounted');mounted=true;clearTimeout(timer);clearInterval(visualTimer);observations.stopBootTracking();panel.hidden=true},
    fail(error){
      if(failed)return
      if(!observedFailure)observations.record(error,'explicit-failure')
      const recorded=observations.snapshot().errors;failureReport=recorded[recorded.length-1]
      failed=true;clearTimeout(timer);clearInterval(visualTimer);observations.stopBootTracking()
      const host=document.getElementById('ui')
      if(host){host.hidden=true;host.inert=true;host.setAttribute('aria-hidden','true')}
      try {handlers?.stop()} catch {/* A broken app cannot break the recovery controls. */}
      console.error('[startup]',error)
      panel.hidden=false;panel.setAttribute('role','alert');surface=presentation.fail(phases[phases.length-1]?.name??'',failureReport?.atMs??observations.elapsedMs());controls.length=0
      const heading=document.createElement('h1');heading.textContent=mounted?words.runtimeTitle:words.title;surface.append(heading)
      const help=document.createElement('p');help.textContent=handlers?words.help:words.resourceHelp;surface.append(help)
      const cause=document.createElement('p');cause.className='startup-cause';cause.textContent=failureReport?.message.slice(0,240)??'';surface.append(cause)
      button(words.retry,()=>location.reload())
      reportControls()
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
      surface.append(note)
      const label=document.createElement('label');label.textContent=words.slot+' '
      const select=document.createElement('select');select.setAttribute('aria-label',words.slot)
      for(const id of [1,2,3]){const option=document.createElement('option');option.value=String(id);option.textContent=String(id);select.append(option)}
      try {const id=localStorage.getItem('sigilwright.save.active.v1');select.value=id&&['1','2','3'].includes(id)?id:'1'} catch {/* Keep an explicit choice available. */}
      label.append(select);surface.append(label)
      button(words.switch,()=>{try{localStorage.setItem('sigilwright.save.active.v1',select.value);location.reload()}catch(e){note.textContent=String(e)}})
      const advanced=document.createElement('details');advanced.className='startup-advanced'
      const advancedTitle=document.createElement('summary');advancedTitle.textContent=words.advanced;advanced.append(advancedTitle);surface.append(advanced)
      const danger=document.createElement('section');advanced.append(danger)
      const warning=document.createElement('strong');warning.textContent=words.clearWarning;danger.append(warning)
      const clearHelp=document.createElement('p');clearHelp.textContent=words.clearHelp;danger.append(clearHelp)
      const clearNote=document.createElement('p');clearNote.setAttribute('role','status')
      const clear=button(words.clear,()=>{
        if(!window.confirm(words.clearWarning+'\n'+words.clearHelp))return
        erasing=true;for(const control of controls)control.disabled=true;select.disabled=true;clearNote.textContent=words.clearing
        void Promise.resolve().then(()=>{handlers?.beforeClear?.();handlers?.stop();return clearSiteData(()=>{clearNote.textContent=words.clearWaiting})}).then(()=>location.reload()).catch(error=>{
          clearNote.textContent=error instanceof SiteDataClearError&&error.blocked?words.clearBlocked:words.clearFailed
          for(const control of controls)control.disabled=false;select.disabled=false;backup.disabled=!handlers
        })
      },danger)
      clear.className='startup-button danger';danger.append(clearNote)
      heading.tabIndex=-1;heading.focus()
    },
  }
  return guard
}
