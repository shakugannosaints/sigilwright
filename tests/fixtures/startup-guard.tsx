import { useEffect, useState } from 'react'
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
function OptionalScript(){
  const [clicks,setClicks]=useState(0)
  const [resourceFailed,setResourceFailed]=useState(false)
  useEffect(()=>{const script=document.createElement('script');script.onerror=()=>setResourceFailed(true);script.src='/__audit_missing_analytics.js';document.body.append(script);return()=>script.remove()},[])
  return <><button onClick={()=>setClicks(clicks+1)}>Healthy interface {clicks}</button><output>Optional script failed: {String(resourceFailed)}</output></>
}
if(scenario!=='timeout')createRoot(document.getElementById('ui')!).render(<StartupBoundary guard={guard}>{scenario==='optional-script'?<OptionalScript/>:scenario==='async'?<AsyncCrash/>:scenario==='effect'?<EffectCrash/>:<Crash/>}</StartupBoundary>)
