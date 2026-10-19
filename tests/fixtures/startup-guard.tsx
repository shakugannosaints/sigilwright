import { useEffect } from 'react'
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
if(scenario!=='timeout')createRoot(document.getElementById('ui')!).render(<StartupBoundary guard={guard}>{scenario==='async'?<AsyncCrash/>:scenario==='effect'?<EffectCrash/>:<Crash/>}</StartupBoundary>)
