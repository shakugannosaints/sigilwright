import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {createStartupGuard,STARTUP_TIMEOUT_MS} from '../src/ui/startupGuard'

class Element {
  style={cssText:''};hidden=false;inert=false;textContent='';value=''
  children:Element[]=[];attributes=new Map<string,string>()
  constructor(readonly tag:string){}
  setAttribute(key:string,value:string){this.attributes.set(key,value)}
  addEventListener(){}
  append(...children:Element[]){this.children.push(...children)}
  replaceChildren(){this.children=[]}
  focus(){}
}
class Script extends Element {src='';type='';constructor(){super('script')}}
class ScriptError {constructor(readonly filename:string,readonly error:Error|null,readonly message=error?.message??''){}}
let panel:Element,host:Element,listeners:Map<string,(event:unknown)=>void>
const stop=vi.fn()
beforeEach(()=>{
  vi.useFakeTimers();stop.mockClear();panel=new Element('section');host=new Element('div');listeners=new Map()
  vi.stubGlobal('HTMLScriptElement',Script);vi.stubGlobal('ErrorEvent',ScriptError)
  vi.stubGlobal('window',{addEventListener:(name:string,listener:(event:unknown)=>void)=>listeners.set(name,listener)})
  vi.stubGlobal('document',{readyState:'complete',getElementById:(id:string)=>id==='ui'?host:panel,createElement:(tag:string)=>new Element(tag),querySelectorAll:()=>[]})
  vi.stubGlobal('localStorage',{getItem:()=>null})
  vi.stubGlobal('location',{origin:'https://sigilwright.manus.game',href:'https://sigilwright.manus.game/',pathname:'/'})
  vi.stubGlobal('navigator',{userAgent:'test browser'})
  vi.spyOn(console,'error').mockImplementation(()=>{})
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks()})
const resourceError=(src:string,type='')=>{const target=new Script();target.src=src;target.type=type;listeners.get('error')!({target})}
const diagnostic=()=>JSON.parse(panel.children.find(child=>child.tag==='textarea')!.value)

describe('startup recovery and hosting scripts',()=>{
  it.each(['ResizeObserver loop completed with undelivered notifications.','ResizeObserver loop limit exceeded'])('keeps the game running for the browser layout notice: %s',message=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})})
    listeners.get('error')!(new ScriptError('https://sigilwright.manus.game/',null,message))
    expect(guard.failed).toBe(false)
    guard.ready();listeners.get('error')!(new ScriptError('',null,message))
    expect(guard.failed).toBe(false);expect(panel.hidden).toBe(true);expect(host.hidden).toBe(false);expect(stop).not.toHaveBeenCalled()
  })
  it('still stops for a real exception even if its message matches a browser layout notice',()=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})});guard.ready()
    listeners.get('error')!(new ScriptError('',new Error('ResizeObserver loop completed with undelivered notifications.')))
    expect(guard.failed).toBe(true);expect(stop).toHaveBeenCalledOnce()
    expect(panel.children.find(child=>child.tag==='h1')?.textContent).toBe('游戏运行中断')
  })
  it('does not stop startup when the observed Cloudflare analytics download fails',()=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})})
    resourceError('https://static.cloudflareinsights.com/beacon.min.js/vce701823')
    expect(guard.failed).toBe(false);expect(stop).not.toHaveBeenCalled();expect(host.hidden).toBe(false)
    guard.ready();expect(panel.hidden).toBe(true)
    resourceError('https://static.cloudflareinsights.com/beacon.min.js/vce701823')
    expect(guard.failed).toBe(false);expect(panel.hidden).toBe(true);expect(stop).not.toHaveBeenCalled()
  })
  it('ignores optional classic scripts and external module resource failures',()=>{
    const guard=createStartupGuard();guard.ready()
    resourceError('https://sigilwright.manus.game/cdn-cgi/optional-analytics.js')
    resourceError('https://example.com/optional-module.js','module')
    expect(guard.failed).toBe(false);expect(host.hidden).toBe(false)
  })
  it('still exposes recovery for a failed game module and stops runtime work',()=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})})
    resourceError('https://sigilwright.manus.game/assets/game.js','module')
    expect(guard.failed).toBe(true);expect(stop).toHaveBeenCalledOnce();expect(host.hidden).toBe(true)
    expect(diagnostic().error).toContain('Script load failed: https://sigilwright.manus.game/assets/game.js')
    expect(diagnostic().startup.saveReaderAvailable).toBe(true)
  })
  it('still reports rejected game imports, including stylesheet preload failures',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    listeners.get('unhandledrejection')!({reason:new Error('Unable to preload CSS for /assets/game.css')})
    expect(guard.failed).toBe(true);expect(diagnostic().error).toContain('Unable to preload CSS')
  })
  it('records the last startup phase on timeout without depending on resource diagnostic APIs',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    listeners.get('error')!(new ScriptError('',null,'ResizeObserver loop completed with undelivered notifications.'))
    vi.spyOn(performance,'getEntriesByType').mockImplementation(()=>{throw new Error('unavailable')})
    vi.advanceTimersByTime(STARTUP_TIMEOUT_MS)
    expect(guard.failed).toBe(true)
    expect(diagnostic().startup).toMatchObject({elapsedMs:STARTUP_TIMEOUT_MS,saveReaderAvailable:false,phases:[{name:'loading-game-module',afterMs:0}]})
    expect(panel.attributes.get('role')).toBe('alert')
  })
  it('keeps game exceptions fatal while ignoring browser extension exceptions',()=>{
    const guard=createStartupGuard();guard.ready()
    listeners.get('error')!(new ScriptError('edge-extension://extension/script.js',new Error('extension failure')))
    expect(guard.failed).toBe(false)
    listeners.get('error')!(new ScriptError('https://sigilwright.manus.game/assets/game.js',new Error('game failure')))
    expect(guard.failed).toBe(true);expect(diagnostic().error).toContain('game failure')
  })
})
