import {expect,it} from 'vitest'
import {strToU8,zlibSync} from 'fflate'
import '../src/content'
import {newState} from '../src/core/economy/state'
import {SavePartsBuilder,joinSave} from '../src/core/save/parts'
import {readSaveImages} from '../src/core/save/indexed'
import {deserialize} from '../src/core/save/save'
import {emptySpatialDoc} from '../src/core/spatial/types'
it('reads both draft dimensions and the immutable world memorial from actual compressed database records',async()=>{const s=newState();s.studioDrafts={'2':{name:'planar draft',doc:{shapes:[],nextSeq:1}},'3':{name:'spatial draft',doc:emptySpatialDoc()}};s.worldEnding={at:60,layout:structuredClone(s.spatialWorld),blueprint:structuredClone(s.blueprint),designs:{}};const image={...new SavePartsBuilder().capture(s),seq:1,slot:1};const records=Object.entries(image.records).map(([key,raw])=>({key:[1,key],data:zlibSync(strToU8(raw))}));const db={transaction(){const tx={objectStore(name:string){return{getAll(){const r={result:name==='slots'?[image]:records} as IDBRequest;queueMicrotask(()=>r.onsuccess?.({} as Event));return r}}}};queueMicrotask(()=>queueMicrotask(()=>(tx as unknown as IDBTransaction).oncomplete?.({} as Event)));return tx}} as unknown as IDBDatabase;const images=await readSaveImages(db),loaded=deserialize(joinSave(images[1])!);expect(loaded.studioDrafts?.['2']?.name).toBe('planar draft');expect(loaded.studioDrafts?.['3']?.name).toBe('spatial draft');expect(loaded.worldEnding).toEqual(s.worldEnding)})
