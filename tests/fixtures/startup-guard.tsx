import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { StartupBoundary } from '../../src/ui/mount'
import { createStartupGuard } from '../../src/ui/startupGuard'
if(location.hostname!=='127.0.0.1'||location.port!=='3214')throw new Error('Use the dedicated localhost audit origin')
const scenario=new URLSearchParams(location.search).get('case')??'render'
const guard=createStartupGuard(scenario==='timeout'?1000:30_000)
let stops=0
guard.attach({stop(){stops++;document.body.dataset.stops=String(stops)},backup:async()=>{throw new Error('fixture backup unavailable')}})
function Crash():never {throw new Error('fixture render failure')}
function EffectCrash(){useEffect(()=>{throw new Error('fixture effect failure')},[]);return <div>Before effect</div>}
function AsyncCrash(){useEffect(()=>{setTimeout(()=>{throw new Error('fixture async failure')},50)},[]);return <div>Before asynchronous failure</div>}
function Healthy(){const [clicks,setClicks]=useState(0);return <button onClick={()=>setClicks(clicks+1)}>Healthy interface {clicks}</button>}
if(scenario==='extension'){
  // Execute a harmless stand-in for an injected userscript before React mounts.
  const script=document.createElement('script')
  script.textContent=`try { throw new TypeError("Cannot read properties of null (reading 'forEach')") } catch(error) {
    window.dispatchEvent(new ErrorEvent('error',{error,filename:''})); Promise.reject(error);
  }
  throw new Error('fixture native extension error');
  //# sourceURL=chrome-extension://fixture/userscript.html`
  document.body.append(script);script.remove()
}
function OptionalScript(){
  const [clicks,setClicks]=useState(0)
  const [resourceFailed,setResourceFailed]=useState(false)
  useEffect(()=>{const script=document.createElement('script');script.onerror=()=>setResourceFailed(true);script.src='/__audit_missing_analytics.js';document.body.append(script);return()=>script.remove()},[])
  return <><button onClick={()=>setClicks(clicks+1)}>Healthy interface {clicks}</button><output>Optional script failed: {String(resourceFailed)}</output></>
}
function ResizeDelivery(){
  const box=useRef<HTMLDivElement>(null),[clicks,setClicks]=useState(0),[notices,setNotices]=useState(0)
  useEffect(()=>{
    const el=box.current!;let changed=false
    const onError=(event:ErrorEvent)=>{if(event.message==='ResizeObserver loop completed with undelivered notifications.'){
      document.body.dataset.resizeNotice=JSON.stringify({filename:event.filename,errorPresent:event.error!=null,line:event.lineno,column:event.colno})
      setNotices(n=>n+1)
    }}
    window.addEventListener('error',onError)
    // One real callback changes its own observed width, then settles. This makes
    // Chromium emit the native delivery notice without a persistent resize loop.
    const observer=new ResizeObserver(()=>{if(!changed){changed=true;el.style.width='120px'}})
    observer.observe(el)
    return()=>{observer.disconnect();window.removeEventListener('error',onError)}
  },[])
  return <><div ref={box} style={{width:100,height:20}}>Observed box</div><button onClick={()=>setClicks(clicks+1)}>Healthy interface {clicks}</button><output>Native resize notices: {notices}</output></>
}
if(scenario!=='timeout')createRoot(document.getElementById('ui')!).render(<StartupBoundary guard={guard}>{scenario==='extension'?<Healthy/>:scenario==='resize-observer'?<ResizeDelivery/>:scenario==='optional-script'?<OptionalScript/>:scenario==='async'?<AsyncCrash/>:scenario==='effect'?<EffectCrash/>:<Crash/>}</StartupBoundary>)
