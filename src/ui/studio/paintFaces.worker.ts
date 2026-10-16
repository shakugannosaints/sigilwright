import '../../content'
import { paintFaces } from '../../core/paint/areas'
import type { SigilDoc } from '../../core/sigil/types'

export function installPaintFacesWorker() {
  const host=self as unknown as {onmessage:(e:MessageEvent<{key:string;doc:SigilDoc}>)=>void;postMessage(data:unknown):void}
  host.onmessage=({data})=>{
    try { host.postMessage({key:data.key,geometry:paintFaces(data.doc)}) }
    catch { host.postMessage({key:data.key,error:true}) }
  }
}
