/** Passive boot observations. Never reads save contents or probes a graphics context. */
export interface StartupAsset {
  url:string; kind:string; required:boolean; state:'pending'|'loaded'|'failed'; discoveredAtMs:number
  navigationStartMs?:number; durationMs?:number; responseStatus?:number; transferBytes?:number; encodedBytes?:number; decodedBytes?:number
  dnsMs?:number; connectMs?:number; tlsMs?:number; ttfbMs?:number; downloadMs?:number; protocol?:string; confirmedBy?:string
}
type ErrorRow={atMs:number; source:string; ignored?:string; name?:string; message:string; stack?:string; filename?:string; line?:number; column?:number}
const read=<T>(get:()=>T,fallback:T):T=>{try{return get()}catch{return fallback}}
const rounded=(n:number)=>Number.isFinite(n)?Math.max(0,Math.round(n)):undefined
export function diagnosticUrl(value:string):string {
  return read(()=>{const u=new URL(value,location.href);if(u.protocol==='data:')return 'data:[inline resource]';return (u.origin==='null'?`${u.protocol}//${u.host}`:u.origin)+u.pathname},value.split(/[?#]/)[0].slice(0,1000))
}
const clean=(value:unknown,limit=5000)=>read(()=>String(value).replace(/(?:https?|file|chrome-extension|edge-extension|moz-extension|safari-web-extension):\/\/[^\s)]+/g,diagnosticUrl).slice(0,limit),'unavailable')
export function createStartupDiagnostics() {
  const began=read(()=>performance.now(),0),assets=new Map<string,StartupAsset>(),errors:ErrorRow[]=[]
  const policyViolations:Array<{atMs:number;directive:string;blockedUrl:string;disposition:string;filename?:string;line:number;column:number}>=[]
  const now=()=>rounded(read(()=>performance.now(),began)-began)??0
  const ensure=(src:string,kind:string,required=false)=>{
    const key=read(()=>new URL(src,location.href).href,src)
    let asset=assets.get(key)
    if(!asset&&required&&assets.size>=96){const optional=[...assets.entries()].find(([,a])=>!a.required);if(optional)assets.delete(optional[0])}
    if(!asset&&assets.size<96){asset={url:diagnosticUrl(key),kind,required,state:'pending',discoveredAtMs:now()};assets.set(key,asset)}
    if(asset&&required){asset.required=true;asset.kind=kind}
    return asset
  }
  const element=(target:unknown)=>{
    const el=target as {tagName?:string;src?:string;href?:string;rel?:string;type?:string}|null
    const tag=el?.tagName?.toLowerCase()
    if(tag!=='link'&&tag!=='script')return
    const src=el?.href||el?.src;if(!src)return
    const kind=tag==='script'?'script':el?.rel==='stylesheet'?'stylesheet':'modulepreload'
    const same=read(()=>new URL(src,location.href).origin===location.origin,false)
    return ensure(src,kind,same&&(tag==='script'?el?.type==='module':el?.rel==='stylesheet'||el?.rel==='modulepreload'))
  }
  const discover=()=>read(()=>{for(const el of document.querySelectorAll('script[src],link[rel="modulepreload"],link[rel="stylesheet"]'))element(el)},undefined)
  const timings=()=>read(()=>{
    const rows=performance.getEntriesByType('resource') as PerformanceResourceTiming[]
    for(const r of rows.slice(-128)){
      const a=ensure(r.name,r.initiatorType);if(!a)continue
      const status=(r as PerformanceResourceTiming&{responseStatus?:number}).responseStatus
      if(a.state!=='failed'){a.state=status&&status>=400?'failed':'loaded';a.confirmedBy='resource-timing'}
      Object.assign(a,{navigationStartMs:rounded(r.startTime),durationMs:rounded(r.duration),responseStatus:status||undefined,
        transferBytes:r.transferSize,encodedBytes:r.encodedBodySize,decodedBytes:r.decodedBodySize,
        dnsMs:rounded(r.domainLookupEnd-r.domainLookupStart),connectMs:rounded(r.connectEnd-r.connectStart),
        tlsMs:r.secureConnectionStart>0?rounded(r.connectEnd-r.secureConnectionStart):undefined,
        ttfbMs:r.responseStart>0?rounded(r.responseStart-r.requestStart):undefined,
        downloadMs:r.responseStart>0?rounded(r.responseEnd-r.responseStart):undefined,protocol:r.nextHopProtocol})
    }
  },undefined)
  discover();timings()
  const observer=read(()=>{const o=new MutationObserver(discover);o.observe(document.head,{childList:true,subtree:true,attributes:true,attributeFilter:['href','src','rel']});return o},undefined)
  const resourceEvent=(event:Event)=>read(()=>{const a=element(event.target);if(a){a.state=event.type==='error'?'failed':'loaded';a.confirmedBy=`element-${event.type}`}},undefined)
  const list=()=>{discover();timings();return [...assets.values()].map(a=>({...a}))}
  return {
    elapsedMs:now,
    resourceEvent,
    policyViolation(event:SecurityPolicyViolationEvent){
      read(()=>{
        policyViolations.push({atMs:now(),directive:event.effectiveDirective,blockedUrl:event.blockedURI.includes(':')?diagnosticUrl(event.blockedURI):event.blockedURI,
          disposition:event.disposition,filename:event.sourceFile?diagnosticUrl(event.sourceFile):undefined,line:event.lineNumber,column:event.columnNumber})
        if(policyViolations.length>12)policyViolations.shift()
      },undefined)
    },
    assets:()=>list().filter(a=>a.required),
    record(error:unknown,source:string,event?:ErrorEvent,ignored?:string){
      const e=error as {name?:unknown;message?:unknown;stack?:unknown}|null
      const row:ErrorRow={atMs:now(),source,ignored,message:clean(read(()=>e?.message??error,error)),
        name:read(()=>typeof e?.name==='string'?e.name:undefined,undefined),stack:read(()=>typeof e?.stack==='string'?clean(e.stack,12000):undefined,undefined)}
      if(event)Object.assign(row,{filename:event.filename?diagnosticUrl(event.filename):undefined,line:event.lineno,column:event.colno})
      errors.push(row);if(errors.length>24)errors.shift()
    },
    stopBootTracking(){observer?.disconnect()},
    snapshot(){
      const all=list(),core=all.filter(a=>a.required)
      const connection=read(()=>(navigator as Navigator&{connection?:{effectiveType?:string;rtt?:number;downlink?:number;saveData?:boolean}}).connection,undefined)
      const navigation=read(()=>performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined,undefined)
      return {
        assets:core,otherResources:all.filter(a=>!a.required),
        assetSummary:{total:core.length,loaded:core.filter(a=>a.state==='loaded').length,pending:core.filter(a=>a.state==='pending').length,failed:core.filter(a=>a.state==='failed').length},
        errors:errors.map(e=>({...e})),policyViolations:policyViolations.map(v=>({...v})),
        environment:{online:read(()=>navigator.onLine,null),visibility:document.visibilityState,language:read(()=>navigator.language,''),languages:read(()=>Array.from(navigator.languages),[]),
          platform:read(()=>navigator.platform,''),cores:read(()=>navigator.hardwareConcurrency,undefined),deviceMemoryGiB:read(()=>(navigator as Navigator&{deviceMemory?:number}).deviceMemory,undefined),
          secureContext:read(()=>window.isSecureContext,false),cookieEnabled:read(()=>navigator.cookieEnabled,undefined),
          viewport:read(()=>({width:window.innerWidth,height:window.innerHeight,ratio:window.devicePixelRatio,visualWidth:window.visualViewport?.width,visualHeight:window.visualViewport?.height}),undefined),
          connection:connection?{effectiveType:connection.effectiveType,rttMs:connection.rtt,downlinkMbps:connection.downlink,saveData:connection.saveData}:undefined,
          apis:{worker:read(()=>typeof Worker!=='undefined',false),indexedDB:read(()=>typeof indexedDB!=='undefined',false),localStorage:read(()=>typeof localStorage!=='undefined',false),webAssembly:read(()=>typeof WebAssembly!=='undefined',false),
            resizeObserver:read(()=>typeof ResizeObserver!=='undefined',false),offscreenCanvas:read(()=>typeof OffscreenCanvas!=='undefined',false),webGL2:read(()=>typeof WebGL2RenderingContext!=='undefined',false),
            cryptoSubtle:read(()=>!!globalThis.crypto?.subtle,false),performanceObserver:read(()=>typeof PerformanceObserver!=='undefined',false)}},
        navigation:navigation?{type:navigation.type,redirectCount:navigation.redirectCount,dnsMs:rounded(navigation.domainLookupEnd-navigation.domainLookupStart),
          connectMs:rounded(navigation.connectEnd-navigation.connectStart),ttfbMs:rounded(navigation.responseStart-navigation.requestStart),
          domContentLoadedMs:rounded(navigation.domContentLoadedEventEnd),loadMs:rounded(navigation.loadEventEnd),transferBytes:navigation.transferSize,responseStatus:(navigation as PerformanceNavigationTiming&{responseStatus?:number}).responseStatus}:undefined,
      }
    },
  }
}
