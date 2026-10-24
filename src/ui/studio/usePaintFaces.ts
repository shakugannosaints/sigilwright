import { useEffect, useMemo, useState } from 'react'
import { paintFaces } from '../../core/paint/areas'
import type { RegionGeometry } from '../../core/geometry/regions'
import type { SigilDoc } from '../../core/sigil/types'
import { useStudio } from './studioStore'

/** Color-only edits reuse their faces. Geometry work is cancellable and never
 * shares the production/quality preview's permission or completion state. */
export function usePaintFaces(doc:SigilDoc,enabled:boolean) {
  const retry=useStudio(s=>s.paintRetry)
  const key=useMemo(()=>JSON.stringify(doc.shapes.map(s=>[s.id,s.prim,s.p,!!s.guide])),[doc.shapes])
  const [done,setDone]=useState<{key:string;geometry?:RegionGeometry}>()
  useEffect(()=>{
    if(!enabled)return
    let active=true,worker:Worker|undefined,timeout:number
    useStudio.getState().set({paintStatus:'pending'})
    const fail=()=>{window.clearTimeout(timeout);if(active){setDone({key});useStudio.getState().set({paintStatus:'error'})}worker?.terminate()}
    const accept=(geometry:RegionGeometry)=>{
      if(!active)return
      window.clearTimeout(timeout)
      setDone({key,geometry});useStudio.getState().set({paintStatus:geometry.warning?'limit':'ready'});worker?.terminate()
    }
    const timer=window.setTimeout(()=>{
      const source:SigilDoc={shapes:JSON.parse(key).map(([id,prim,p,guide]:[string,string,Record<string,number>,boolean],i:number)=>({id,prim,p,guide,seq:i+1})),nextSeq:doc.nextSeq}
      if(typeof Worker==='undefined'){
        // No unbounded synchronous fallback for dense curves.
        if(source.shapes.length>24||source.shapes.some(s=>['rose','cycloid','spiral'].includes(s.prim))) {fail();return}
        try{accept(paintFaces(source))}catch{fail()}
        return
      }
      try{
        worker=new Worker(new URL('../compute.worker.ts',import.meta.url),{type:'module',name:'paintFaces'})
        worker.onmessage=({data})=>{if(data.key!==key)return;if(data.geometry)accept(data.geometry);else fail()}
        worker.onerror=event=>{event.preventDefault();fail()}
        worker.postMessage({key,doc:source})
      }catch{fail()}
    },60)
    timeout=window.setTimeout(fail,15000)
    return ()=>{active=false;window.clearTimeout(timer);window.clearTimeout(timeout);worker?.terminate()}
  },[key,enabled,retry])
  return enabled&&done?.key===key&&!done.geometry?.warning?done.geometry:undefined
}
