import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import type {SavePatch} from '../src/core/save/parts'
const indexed=vi.hoisted(()=>({open:vi.fn(),read:vi.fn(),write:vi.fn()}))
vi.mock('../src/core/save/indexed',()=>({openSaveDatabase:indexed.open,readSaveImages:indexed.read,writeSavePatch:indexed.write}))
import {saveTransport} from '../src/ui/saveTransport'
let workers:FakeWorker[]
class FakeWorker {
  onmessage:((e:MessageEvent)=>void)|null=null
  onerror:(()=>void)|null=null
  terminate=vi.fn()
  requests:Array<{id:number;patch?:SavePatch;slot?:number}>=[]
  constructor(){workers.push(this)}
  postMessage(request:{id:number;patch?:SavePatch}){this.requests.push(request)}
}
beforeEach(()=>{
  workers=[];vi.stubGlobal('Worker',FakeWorker)
  indexed.open.mockResolvedValue({close:vi.fn()});indexed.read.mockResolvedValue({});indexed.write.mockResolvedValue(undefined)
})
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
describe('save transport worker fallback',()=>{
  it('falls back after a worker failure and keeps subsequent saves on the database transport',async()=>{
    const transport=saveTransport(),loading=transport.send()
    workers[0].onerror!()
    expect(await loading).toEqual({});expect(indexed.read).toHaveBeenCalledOnce()
    const patch={slot:1,seq:1,root:'{}',records:{},designs:[],album:0,steps:0,draft:false} as SavePatch
    await transport.send(patch)
    expect(indexed.write).toHaveBeenCalledWith(expect.anything(),patch)
    expect(workers).toHaveLength(1);transport.dispose()
  })
  it('does not submit a disposed worker job through fallback storage',async()=>{
    const transport=saveTransport(),loading=transport.send()
    transport.dispose()
    await expect(loading).rejects.toThrow('stopped')
    expect(indexed.open).not.toHaveBeenCalled()
  })
})


it('carries the selected slot through worker messages and database fallback',async()=>{
  const transport=saveTransport(),loading=transport.send(undefined,3)
  expect(workers[0].requests[0]).toMatchObject({slot:3})
  workers[0].onerror!();await loading
  expect(indexed.read).toHaveBeenCalledWith(expect.anything(),3)
  transport.dispose()
})
