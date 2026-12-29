import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {createStartupGuard,STARTUP_TIMEOUT_MS} from '../src/ui/startupGuard'
import { clearSiteData } from '../src/ui/clearSiteData'
vi.mock('../src/ui/clearSiteData', async original => ({ ...await original<typeof import('../src/ui/clearSiteData')>(), clearSiteData: vi.fn() }))

class Element {
  style={cssText:'',setProperty:()=>{}};hidden=false;inert=false;textContent='';value=''
  className='';innerHTML='';open=false
  get tagName(){return this.tag.toUpperCase()}
  children:Element[]=[];attributes=new Map<string,string>()
  listeners=new Map<string,()=>void>()
  constructor(readonly tag:string){}
  setAttribute(key:string,value:string){this.attributes.set(key,value)}
  removeAttribute(key:string){this.attributes.delete(key)}
  addEventListener(name:string,handler:()=>void){this.listeners.set(name,handler)}
  append(...children:Element[]){this.children.push(...children)}
  replaceChildren(...children:Element[]){this.children=[...children]}
  focus(){}
}
class Script extends Element {src='';type='';constructor(){super('script')}}
class ScriptError {constructor(readonly filename:string,readonly error:Error|null,readonly message=error?.message??'',readonly lineno=0,readonly colno=0){}}
let panel:Element,host:Element,listeners:Map<string,(event:unknown)=>void>
const stop=vi.fn()
beforeEach(()=>{
  vi.useFakeTimers();stop.mockClear();panel=new Element('section');host=new Element('div');listeners=new Map()
  vi.stubGlobal('HTMLScriptElement',Script);vi.stubGlobal('ErrorEvent',ScriptError)
  vi.mocked(clearSiteData).mockReset().mockResolvedValue()
  vi.stubGlobal('window',{confirm:vi.fn(()=>false),addEventListener:(name:string,listener:(event:unknown)=>void)=>listeners.set(name,listener)})
  vi.stubGlobal('document',{readyState:'complete',visibilityState:'visible',hidden:false,head:new Element('head'),getElementById:(id:string)=>id==='ui'?host:id==='startup-status'?panel:null,createElement:(tag:string)=>new Element(tag),querySelectorAll:()=>[]})
  vi.stubGlobal('localStorage',{getItem:()=>null})
  vi.stubGlobal('location',{origin:'https://sigilwright.manus.game',href:'https://sigilwright.manus.game/',pathname:'/',reload:vi.fn()})
  vi.stubGlobal('navigator',{userAgent:'test browser'})
  vi.spyOn(console,'error').mockImplementation(()=>{})
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks()})
const resourceError=(src:string,type='')=>{const target=new Script();target.src=src;target.type=type;listeners.get('error')!({target})}
const descendants=(el:Element):Element[]=>el.children.flatMap(child=>[child,...descendants(child)])
const diagnostic=()=>JSON.parse(descendants(panel).find(child=>child.tag==='textarea')!.value)

describe('startup recovery and hosting scripts',()=>{
  it.each([
    [{}, 'ja-JP'],
    [{locale:'unknown'}, 'ja-JP'],
    [{locale:'en-US'}, 'en-US'],
    [{locale:'en-US',followSteamLanguage:true}, 'ja-JP'],
    [{locale:'ru-RU',followSteamLanguage:false}, 'ru-RU'],
  ] as const)('selects the Steam language before loading the catalog with %j',(settings,expected)=>{
    Object.assign(window,{sigilwrightDesktop:{steamLocale:'ja-JP'}})
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify(settings)})
    expect(createStartupGuard().locale).toBe(expected)
  })
  it.each([
    ['ja', undefined, 'ja-JP'], ['ru-RU', undefined, 'ru-RU'],
    ['ja-JP', 'en-US', 'en-US'], ['ru-RU', 'zh-CN', 'zh-CN'],
    ['ru-RU', 'unknown', 'zh-CN'], ['en-GB', undefined, 'zh-CN'],
  ] as const)('selects the startup locale for system %s and stored %s',(system,stored,expected)=>{
    vi.stubGlobal('navigator',{language:system})
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({locale:stored})})
    expect(createStartupGuard().locale).toBe(expected)
  })
  it.each([
    ['ja-JP','ゲームを起動できませんでした','再読み込み'],
    ['ru-RU','Не удалось запустить игру','Перезагрузить'],
  ])('renders %s recovery before the game module loads',(locale,title,retry)=>{
    vi.stubGlobal('localStorage',{getItem:(key:string)=>key==='sigilwright.settings.v1'?JSON.stringify({locale}):null})
    const guard=createStartupGuard()
    expect(guard.locale).toBe(locale)
    guard.fail(new Error('fixture'))
    expect(descendants(panel).find(child=>child.tag==='h1')?.textContent).toBe(title)
    expect(descendants(panel).some(child=>child.tag==='button'&&child.textContent===retry)).toBe(true)
  })
  it('continues waiting for a slow game module after the initial watchdog',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    vi.advanceTimersByTime(STARTUP_TIMEOUT_MS)
    expect(guard.failed).toBe(false);expect(panel.hidden).toBe(false)
    expect(descendants(panel).some(child=>child.textContent.includes('游戏资源还在加载'))).toBe(true)
    expect(stop).not.toHaveBeenCalled()
    vi.advanceTimersByTime(5000);guard.phase('game-module-loaded');guard.attach({stop,backup:async()=>({})});guard.ready()
    vi.advanceTimersByTime(120_000)
    expect(guard.failed).toBe(false);expect(panel.hidden).toBe(true);expect(stop).not.toHaveBeenCalled()
  })
  it('still stops a game module that never finishes loading',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    vi.advanceTimersByTime(120_000)
    expect(guard.failed).toBe(true);expect(diagnostic().startup.elapsedMs).toBe(120_000)
  })
  it('keeps rendering bounded after slow module loading',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    vi.advanceTimersByTime(35_000);guard.phase('game-module-loaded');guard.attach({stop,backup:async()=>({})})
    vi.advanceTimersByTime(STARTUP_TIMEOUT_MS)
    expect(guard.failed).toBe(true);expect(stop).toHaveBeenCalledOnce()
  })
  it('reports an explicit module failure immediately during the grace period',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    vi.advanceTimersByTime(35_000);guard.fail(new Error('fixture module fetch failed'))
    expect(guard.failed).toBe(true);expect(diagnostic().error).toContain('fixture module fetch failed')
  })
  it('retains the original failure after later ignored hosting errors',()=>{
    const guard=createStartupGuard();guard.fail(new Error('original game failure'))
    listeners.get('error')!(new ScriptError('',null,'Script error.'))
    // Opening details refreshes the report while preserving the first fatal cause.
    const report=descendants(panel).find(child=>child.tag==='details'&&child.className==='startup-report')!
    report.open=true;report.listeners.get('toggle')!()
    expect(diagnostic().error).toContain('original game failure')
    expect(diagnostic().startup.errors.at(-1).ignored).toBe('opaque-cross-origin')
  })
  it('freezes failure phase duration while recording later diagnostic capture time',()=>{
    const guard=createStartupGuard();guard.phase('loading-game-module')
    vi.advanceTimersByTime(5000);guard.fail(new Error('fixture failure'))
    vi.advanceTimersByTime(10000)
    const report=descendants(panel).find(child=>child.tag==='details'&&child.className==='startup-report')!
    report.open=true;report.listeners.get('toggle')!()
    expect(diagnostic().startup).toMatchObject({elapsedMs:5000,capturedAfterMs:15000,phases:[{name:'loading-game-module',afterMs:0,durationMs:5000}]})
  })
  it.each(['Script error.','Script error'])('keeps an opaque cross-origin notice nonfatal: %s',message=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})})
    listeners.get('error')!(new ScriptError('',null,message))
    expect(guard.failed).toBe(false)
    guard.ready();listeners.get('error')!(new ScriptError('',null,message))
    expect(guard.failed).toBe(false);expect(panel.hidden).toBe(true);expect(host.hidden).toBe(false);expect(stop).not.toHaveBeenCalled()
  })
  it.each([
    new ScriptError('https://sigilwright.manus.game/assets/game.js',null,'Script error.'),
    new ScriptError('',new Error('Script error.')),
    new ScriptError('',null,'Script error.',12,0),
    new ScriptError('',null,'Script error.',0,8),
  ])('retains fatal handling when a Script error has source details: %j',event=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})});guard.ready()
    listeners.get('error')!(event)
    expect(guard.failed).toBe(true);expect(stop).toHaveBeenCalledOnce()
  })
  it('still times out when an opaque notice precedes an unfinished startup',()=>{
    const guard=createStartupGuard();listeners.get('error')!(new ScriptError('',null,'Script error.'))
    vi.advanceTimersByTime(STARTUP_TIMEOUT_MS);expect(guard.failed).toBe(true)
  })
  it.each(['explicit','rejection'])('retains recovery for a %s Script error value',kind=>{
    const guard=createStartupGuard()
    if(kind==='explicit')guard.fail('Script error.')
    else listeners.get('unhandledrejection')!({reason:'Script error.'})
    expect(guard.failed).toBe(true)
  })
  it('shows the exact warning and cancels clearing without touching storage',()=>{
    const guard=createStartupGuard();guard.fail(new Error('fixture'))
    const danger=descendants(panel).find(child=>child.tag==='section')!
    expect(danger.children.find(child=>child.tag==='strong')!.textContent).toBe('将永久删除所有存档数据')
    expect(descendants(panel).find(child=>child.tag==='p')!.textContent).toContain('诊断详情')
    danger.children.find(child=>child.tag==='button')!.listeners.get('click')!()
    expect(window.confirm).toHaveBeenCalled();expect(clearSiteData).not.toHaveBeenCalled();expect(location.reload).not.toHaveBeenCalled()
  })
  it('stops save writers before confirmed clearing and reloads only after success',async()=>{
    vi.mocked(window.confirm).mockReturnValue(true)
    const beforeClear=vi.fn(),guard=createStartupGuard()
    guard.attach({stop,backup:async()=>({}),beforeClear});guard.fail(new Error('fixture'))
    descendants(panel).find(child=>child.tag==='section')!.children.find(child=>child.tag==='button')!.listeners.get('click')!()
    await vi.waitFor(()=>expect(location.reload).toHaveBeenCalledOnce())
    expect(beforeClear.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(clearSiteData).mock.invocationCallOrder[0])
  })
  it('keeps recovery visible when clearing fails, including without a save reader',async()=>{
    vi.mocked(window.confirm).mockReturnValue(true);vi.mocked(clearSiteData).mockRejectedValue(new Error('denied'))
    const guard=createStartupGuard();guard.fail(new Error('fixture'))
    const danger=descendants(panel).find(child=>child.tag==='section')!
    danger.children.find(child=>child.tag==='button')!.listeners.get('click')!()
    await vi.waitFor(()=>expect(danger.children.filter(child=>child.tag==='p').at(-1)!.textContent).toContain('清除未完成'))
    expect(location.reload).not.toHaveBeenCalled();expect(panel.hidden).toBe(false)
  })
  it('keeps controls locked while a non-cancellable deletion is still pending',async()=>{
    vi.mocked(window.confirm).mockReturnValue(true)
    let finish!:()=>void
    vi.mocked(clearSiteData).mockImplementation(onPending=>{onPending?.();return new Promise<void>((_resolve,reject)=>{finish=()=>reject(new Error('partial clear'))})})
    const guard=createStartupGuard();guard.fail(new Error('fixture'))
    const danger=descendants(panel).find(child=>child.tag==='section')!
    const control=danger.children.find(child=>child.tag==='button')! as Element&{disabled:boolean}
    control.listeners.get('click')!()
    await vi.waitFor(()=>expect(danger.children.filter(child=>child.tag==='p').at(-1)!.textContent).toContain('数据库仍在等待删除'))
    expect(control.disabled).toBe(true);expect(location.reload).not.toHaveBeenCalled()
    finish();await vi.waitFor(()=>expect(control.disabled).toBe(false));expect(location.reload).not.toHaveBeenCalled()
  })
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
    expect(descendants(panel).find(child=>child.tag==='h1')?.textContent).toBe('游戏运行中断')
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
    vi.advanceTimersByTime(120_000)
    expect(guard.failed).toBe(true)
    expect(diagnostic().startup).toMatchObject({elapsedMs:120_000,saveReaderAvailable:false,phases:[{name:'loading-game-module',afterMs:0}]})
    expect(panel.attributes.get('role')).toBe('alert')
  })
  it('keeps game exceptions fatal while ignoring browser extension exceptions',()=>{
    const guard=createStartupGuard();guard.ready()
    listeners.get('error')!(new ScriptError('edge-extension://extension/script.js',new Error('extension failure')))
    expect(guard.failed).toBe(false)
    listeners.get('error')!(new ScriptError('https://sigilwright.manus.game/assets/game.js',new Error('game failure')))
    expect(guard.failed).toBe(true);expect(diagnostic().error).toContain('game failure')
  })
  it.each(['chrome-extension','edge-extension','moz-extension','safari-web-extension','ms-browser-extension'])('ignores %s throwing frames in errors and promise rejections',scheme=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})})
    const error=new Error("Cannot read properties of null (reading 'forEach')")
    error.stack=`TypeError: ${error.message}\n    at ${scheme}://fixture/userscript.html?name=Lanzou.user.js:55:11\n    at Proxy.<anonymous> (${scheme}://fixture/userscript.html:58:3)\n    at At (<anonymous>:10:89)`
    for(const filename of ['',location.href])listeners.get('error')!(new ScriptError(filename,error))
    listeners.get('unhandledrejection')!({reason:error})
    guard.ready()
    listeners.get('unhandledrejection')!({reason:error})
    expect(guard.failed).toBe(false);expect(panel.hidden).toBe(true);expect(host.inert).toBe(false);expect(stop).not.toHaveBeenCalled()
  })
  it('recognizes Firefox stacks and error-like objects from another realm',()=>{
    const guard=createStartupGuard()
    listeners.get('unhandledrejection')!({reason:{stack:'run@moz-extension://fixture/script.js:55:11\n@https://sigilwright.manus.game/:1:2'}})
    expect(guard.failed).toBe(false)
  })
  it.each(['','chrome-extension://fixture/caller.js'])('keeps game throwing frames fatal even with an extension caller or filename (%s)',filename=>{
    const guard=createStartupGuard();guard.attach({stop,backup:async()=>({})})
    const error=new Error('game failure')
    error.stack='Error: game failure\n    at run (https://sigilwright.manus.game/assets/game.js:12:3)\n    at chrome-extension://fixture/caller.js:4:5'
    listeners.get('error')!(new ScriptError(filename,error))
    expect(guard.failed).toBe(true);expect(stop).toHaveBeenCalledOnce()
  })
  it.each([
    {stack:'Error: chrome-extension://fixture/mentioned.js\n    at <anonymous>:1:2\n    at chrome-extension://fixture/caller.js:4:5'},
    'chrome-extension://fixture/mentioned.js failed',null,
  ])('retains recovery for ambiguous rejection values: %j',reason=>{
    const guard=createStartupGuard();listeners.get('unhandledrejection')!({reason})
    expect(guard.failed).toBe(true)
  })
  it('does not filter explicit game failures even when their stack points to an extension',()=>{
    const guard=createStartupGuard(),error=new Error('owned import failure')
    error.stack='Error: owned import failure\n    at chrome-extension://fixture/intercept.js:1:2'
    guard.fail(error);expect(guard.failed).toBe(true)
  })
  it('still times out if an ignored extension failure is followed by no game interface',()=>{
    const guard=createStartupGuard()
    listeners.get('unhandledrejection')!({reason:{stack:'Error: unrelated\n    at chrome-extension://fixture/script.js:1:2'}})
    vi.advanceTimersByTime(STARTUP_TIMEOUT_MS);expect(guard.failed).toBe(true)
  })
})
