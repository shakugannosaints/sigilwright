import '../../content'
import { WorldPreviewEngine } from './worldPreview'
import { observePerformance } from '../../core/performance'
export function installWorldWorker() {
  const engine=new WorldPreviewEngine(); let seq=0,key=''
  observePerformance(s=>self.postMessage({seq,key,performanceMs:s.ms}))
  self.onmessage=({data}:MessageEvent<{seq:number;key:string;snapshot?:string}>)=>{seq=data.seq;key=data.key;try{self.postMessage(engine.evaluate(data))}catch(error){self.postMessage({seq,key,error:String(error)})}}
}
