import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStartupDiagnostics, diagnosticUrl } from '../src/ui/startupDiagnostics'
let elements:unknown[],resources:unknown[]
const link=(file:string)=>({tagName:'LINK',href:`https://game.test/assets/${file}`,rel:'modulepreload'})
const timing=(name:string,status=200)=>({name,initiatorType:'script',startTime:12,duration:180,responseStatus:status,transferSize:100,encodedBodySize:80,decodedBodySize:150,
  domainLookupStart:1,domainLookupEnd:3,connectStart:3,connectEnd:10,secureConnectionStart:5,requestStart:10,responseStart:90,responseEnd:192,nextHopProtocol:'h2'})
beforeEach(()=>{
  elements=[];resources=[]
  vi.stubGlobal('location',{href:'https://game.test/?private=secret',origin:'https://game.test'})
  vi.stubGlobal('document',{visibilityState:'visible',querySelectorAll:()=>elements})
  vi.stubGlobal('window',{innerWidth:390,innerHeight:844,devicePixelRatio:2,isSecureContext:true})
  vi.stubGlobal('navigator',{userAgent:'Fixture Edge',onLine:true,language:'zh-CN',languages:['zh-CN'],hardwareConcurrency:4,connection:{effectiveType:'4g',rtt:80,downlink:5,saveData:false}})
  vi.spyOn(performance,'getEntriesByType').mockImplementation(type=>(type==='resource'?resources:[]) as PerformanceEntry[])
})
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})
describe('passive startup diagnostics',()=>{
  it('retains pending modules absent from completed resource timing',()=>{
    elements=[link('mount.js?token=secret#part'),link('vendor.js')]
    resources=[timing('https://game.test/assets/vendor.js')]
    const d=createStartupDiagnostics(),snapshot=d.snapshot()
    expect(snapshot.assetSummary).toEqual({total:2,loaded:1,pending:1,failed:0})
    expect(snapshot.assets.find(a=>a.state==='pending')?.url).toBe('https://game.test/assets/mount.js')
    expect(JSON.stringify(snapshot)).not.toContain('secret')
  })
  it('captures DNS, connection, TTFB, status and body sizes without refetching',()=>{
    elements=[link('vendor.js')];resources=[timing('https://game.test/assets/vendor.js')]
    const a=createStartupDiagnostics().assets()[0]
    expect(a).toMatchObject({state:'loaded',responseStatus:200,dnsMs:2,connectMs:7,tlsMs:5,ttfbMs:80,downloadMs:102,transferBytes:100,encodedBytes:80,decodedBytes:150,protocol:'h2'})
  })
  it('keeps resource failure evidence even if the timing entry has no status',()=>{
    const target=link('missing.js');elements=[target]
    const d=createStartupDiagnostics();d.resourceEvent({type:'error',target} as unknown as Event)
    resources=[timing(target.href,0)]
    expect(d.snapshot().assets[0]).toMatchObject({state:'failed',confirmedBy:'element-error'})
  })
  it('does not count optional hosting scripts as game startup progress',()=>{
    elements=[link('mount.js'),{tagName:'SCRIPT',src:'https://optional.test/analytics.js',type:''}]
    expect(createStartupDiagnostics().snapshot().assetSummary.total).toBe(1)
  })
  it('records error source and ignored classification while stripping URL queries',()=>{
    const d=createStartupDiagnostics(),e=new Error('Fixture failure')
    e.stack='Error: Fixture failure\n at https://game.test/assets/game.js?token=secret:12:3'
    d.record(e,'window-error',{filename:'https://game.test/assets/game.js?key=secret',lineno:12,colno:3} as ErrorEvent)
    d.record('Script error.','window-error',undefined,'opaque-cross-origin')
    const s=d.snapshot()
    expect(s.errors[0]).toMatchObject({source:'window-error',filename:'https://game.test/assets/game.js',line:12,column:3})
    expect(s.errors[1].ignored).toBe('opaque-cross-origin')
    expect(JSON.stringify(s)).not.toContain('secret')
  })
  it('keeps diagnostic history bounded and preserves late critical resources',()=>{
    const d=createStartupDiagnostics()
    resources=Array.from({length:200},(_,i)=>timing(`https://optional.test/${i}.js`))
    d.snapshot();elements=[link('late.js')]
    for(let i=0;i<50;i++)d.record(String(i),'fixture')
    const s=d.snapshot()
    expect(s.assets).toHaveLength(1);expect(s.otherResources.length).toBeLessThan(96);expect(s.errors).toHaveLength(24)
  })
  it('records an observed content-security-policy block with sanitized source',()=>{
    const d=createStartupDiagnostics()
    d.policyViolation({effectiveDirective:'script-src-elem',blockedURI:'https://cdn.test/main.js?secret=value',sourceFile:'https://game.test/?key=private',disposition:'enforce',lineNumber:3,columnNumber:4} as SecurityPolicyViolationEvent)
    const s=d.snapshot()
    expect(s.policyViolations[0]).toMatchObject({directive:'script-src-elem',blockedUrl:'https://cdn.test/main.js',filename:'https://game.test/',disposition:'enforce',line:3,column:4})
    expect(JSON.stringify(s.policyViolations)).not.toContain('secret')
  })
  it('degrades safely when timing, observers and optional browser APIs are absent',()=>{
    vi.spyOn(performance,'getEntriesByType').mockImplementation(()=>{throw new Error('unavailable')})
    vi.stubGlobal('MutationObserver',undefined);vi.stubGlobal('PerformanceObserver',undefined)
    const s=createStartupDiagnostics().snapshot()
    expect(s.assets).toEqual([]);expect(s.environment.apis.performanceObserver).toBe(false)
    expect(s.environment).toMatchObject({online:true,viewport:{width:390,height:844}})
    expect(diagnosticUrl('https://user:password@game.test/assets/a.js?token=secret#part')).toBe('https://game.test/assets/a.js')
    expect(diagnosticUrl('data:text/plain,private-content')).not.toContain('private-content')
    expect(()=>createStartupDiagnostics().policyViolation({} as SecurityPolicyViolationEvent)).not.toThrow()
  })
})
