import '../content'
import { Game } from '../core/economy/game'
import { deserialize, pack, serialize, unpack } from '../core/save/save'
import { saveHeader } from '../core/save/slots'
import { checkSaveText } from '../core/save/limits'
import { SaveSimulationEngine, type SimulationRequest } from './saveSimulationEngine'
import { pointTransfers } from './studio/preview'
import { RegionCacheStorage, CurveProofStorage } from './regionCacheStorage'
import { needsChapterMigrationBackup } from '../core/save/chapterMigration'
import { recoverSave, type RecoveryMode } from '../core/save/compatibility'

export function installSaveLoadWorker() {
  const engine=new SaveSimulationEngine()
  const regions=new RegionCacheStorage(import.meta.env.PROD ? import.meta.url : undefined)
  const curves=new CurveProofStorage(import.meta.env.PROD ? import.meta.url : undefined)
  let queue=Promise.resolve()
  const worker = self as unknown as { onmessage: (e: MessageEvent<{ id: number; raw: string; kind?:'save'|'journal'|'recover'; mode?:RecoveryMode }|SimulationRequest>) => void; postMessage(value: unknown,transfer?:Transferable[]): void }
  worker.onmessage = ({ data }) => { queue=queue.then(async()=>{
    try {
      if(data.kind==='prepare'||data.kind==='tick'||data.kind==='handoff'||data.kind==='begin'||data.kind==='advance'||data.kind==='skip') {
        const [restored,curveProofs]=await Promise.all([regions.restore(),curves.restore()])
        engine.seedCurveProofs(curveProofs.rows)
        const result=engine.compute(data)
        if(result.timings)Object.assign(result.timings,{regionRestoreMs:restored.ms,regionRestoredRows:restored.rows,curveRestoreMs:curveProofs.ms})
        // Finish the optional write before replying: entry disposes this worker
        // immediately after handoff. Errors only lose this optimization.
        if(data.kind==='handoff') {
          const [saved,curveSaved]=await Promise.all([regions.persist(),curves.persist(engine.curveProofCacheEntries())])
          if(result.timings)Object.assign(result.timings,{regionPersistMs:saved.ms,regionPersistedRows:saved.rows,curvePersistMs:curveSaved.ms,curvePersistedRows:curveSaved.rows})
        }
        worker.postMessage(result,result.geometry?.flatMap(row=>pointTransfers(row.preview.points))??[]);return
      }
      if(typeof data.raw!=='string')throw new Error('missing save data')
      checkSaveText(data.raw)
      if(data.kind==='recover') {
        const mode=data.mode==='progress'?'progress':'restart'
        let state=recoverSave(data.raw,mode)
        try {state=new Game(state).state} catch(error) {
          if(mode!=='progress')throw error
          state=new Game(recoverSave(data.raw,'restart')).state
          state.heritage!.report.mode=mode
          state.heritage!.report.skipped.push({path:'progress',reason:String(error)})
        }
        worker.postMessage({id:data.id,raw:serialize(state)});return
      }
      if(data.kind==='journal') {
        const raw=data.raw.startsWith('SWJ1.')?unpack('SWJ1.',data.raw):data.raw
        worker.postMessage({id:data.id,patch:JSON.parse(raw)});return
      }
      // Constructor repairs are also legacy work and must finish before the UI adopts the save.
      const raw = data.raw.trim().startsWith('SW1.') ? unpack('SW1.', data.raw) : data.raw
      const header=saveHeader(raw)
      const state = new Game(deserialize(raw)).state
      const retiredStage=needsChapterMigrationBackup(header)
      const backupCode=retiredStage?(data.raw.trim().startsWith('SW1.')?data.raw:pack('SW1.',data.raw)):undefined
      worker.postMessage({ id: data.id, raw: serialize(state),retiredStage,backupCode })
    } catch (error) { worker.postMessage({ id: data.id, error: String(error) }) }
  }) }
}
