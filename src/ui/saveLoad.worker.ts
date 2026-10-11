import '../content'
import { Game } from '../core/economy/game'
import { deserialize, serialize, unpack } from '../core/save/save'
import { saveHeader } from '../core/save/slots'
import { checkSaveText } from '../core/save/limits'
import { SaveSimulationEngine, type SimulationRequest } from './saveSimulationEngine'
import { pointTransfers } from './studio/preview'

export function installSaveLoadWorker() {
  const engine=new SaveSimulationEngine()
  const worker = self as unknown as { onmessage: (e: MessageEvent<{ id: number; raw: string; kind?:'save'|'journal' }|SimulationRequest>) => void; postMessage(value: unknown,transfer?:Transferable[]): void }
  worker.onmessage = ({ data }) => {
    try {
      if(data.kind==='prepare'||data.kind==='tick'||data.kind==='handoff'||data.kind==='begin'||data.kind==='advance'||data.kind==='skip') {
        const result=engine.compute(data)
        worker.postMessage(result,result.geometry?.flatMap(row=>pointTransfers(row.preview.points))??[]);return
      }
      if(typeof data.raw!=='string')throw new Error('missing save data')
      checkSaveText(data.raw)
      if(data.kind==='journal') {
        const raw=data.raw.startsWith('SWJ1.')?unpack('SWJ1.',data.raw):data.raw
        worker.postMessage({id:data.id,patch:JSON.parse(raw)});return
      }
      // Constructor repairs are also legacy work and must finish before the UI adopts the save.
      const raw = data.raw.trim().startsWith('SW1.') ? unpack('SW1.', data.raw) : data.raw
      saveHeader(raw)
      const state = new Game(deserialize(raw)).state
      worker.postMessage({ id: data.id, raw: serialize(state) })
    } catch (error) { worker.postMessage({ id: data.id, error: String(error) }) }
  }
}
