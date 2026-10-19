import {afterEach,expect,it,vi} from 'vitest'
import {pack,unpack} from '../src/core/save/save'
import {backupRetiredStage,MigrationBackupError} from '../src/core/save/retiredBackup'
afterEach(()=>vi.unstubAllGlobals())
it('uses the owned worker backup for a large original when IndexedDB is unavailable',async()=>{
  const values=new Map<string,string>(),raw=JSON.stringify({original:'x'.repeat(1_100_000)}),code=pack('SW1.',raw)
  vi.stubGlobal('indexedDB',undefined)
  vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)})
  await backupRetiredStage(raw,true,code)
  const stored=values.get('sigilwright.retired-stage-backup.v1')!
  expect(stored).toBe(code);expect(unpack('SW1.',stored)).toBe(raw)
})
it('refuses large synchronous backup compression and retains the exact source in the recovery error',async()=>{
  const raw=JSON.stringify({original:'x'.repeat(1_100_000)}),write=vi.fn()
  vi.stubGlobal('indexedDB',undefined);vi.stubGlobal('localStorage',{getItem:()=>null,setItem:write})
  try {await backupRetiredStage(raw,true);expect.fail('expected recovery error')}
  catch(error){expect(error).toBeInstanceOf(MigrationBackupError);expect((error as MigrationBackupError).raw).toBe(raw)}
  expect(write).not.toHaveBeenCalled()
})
