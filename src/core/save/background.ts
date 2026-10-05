import type { GameState } from '../economy/types'
import { deserialize, pack, unpack } from './save'
import { saveHeader, saveSlotKey, SAVE_SLOT_IDS, type SaveSlotId, type SaveSlotInfo } from './slots'
import { BACKEND_KEY, journalKey, joinSave, mergeSave, SavePartsBuilder, type SaveImage, type SavePatch } from './parts'

type Storage = Pick<globalThis.Storage,'getItem'|'setItem'|'removeItem'>
const JOURNAL_PREFIX = 'SWJ1.'
const readJournal = (raw: string): SavePatch => JSON.parse(raw.startsWith(JOURNAL_PREFIX) ? unpack(JOURNAL_PREFIX,raw) : raw)
export interface SaveTransport { send(patch?: SavePatch): Promise<Record<number,SaveImage> | void>; dispose(): void }

/** One durable synchronous journal plus one Worker job and its latest replacement per slot. */
export class BackgroundSaves {
  private images: Record<number,SaveImage> = {}
  private invalid = new Map<number,string>()
  private builders = new Map<number,SavePartsBuilder>()
  private pending = new Map<SaveSlotId,SavePatch>()
  private writing = new Map<SaveSlotId,Promise<void>>()
  private journalBytes = new Map<SaveSlotId,string>()
  private sequence = Date.now()*1024
  constructor(private storage: Storage,private transport: SaveTransport,private onError: (error:unknown)=>void = ()=>{}) {}

  async initialize(): Promise<void> {
    this.images=await this.transport.send() as Record<number,SaveImage>
    for(const image of Object.values(this.images)) this.sequence=Math.max(this.sequence,image.seq)
    for(const id of SAVE_SLOT_IDS) {
      const rawJournal=this.storage.getItem(journalKey(id))
      if(rawJournal) {
        const patch=readJournal(rawJournal)
        if(patch.slot!==id || !Number.isSafeInteger(patch.seq) || !Array.isArray(patch.designs) || !patch.records || typeof patch.root!=='string') throw new Error('unreadable save journal')
        this.sequence=Math.max(this.sequence,patch.seq)
        if(patch.seq>(this.images[id]?.seq??0)) {
          const recovered=mergeSave(this.images[id],patch)
          const raw=joinSave(recovered)
          if(raw) saveHeader(raw)
          await this.transport.send(patch)
          this.images[id]=recovered
        }
        if(this.storage.getItem(journalKey(id))===rawJournal) {
          this.storage.removeItem(journalKey(id));this.storage.removeItem(saveSlotKey(id))
        }
      }
      const legacy=this.storage.getItem(saveSlotKey(id))
      if(legacy!==null) {
        if(this.images[id]) {try {this.storage.removeItem(saveSlotKey(id))} catch(error){this.onError(error)};continue}
        let state:GameState
        try {saveHeader(legacy);state=deserialize(legacy)} catch {this.invalid.set(id,legacy);continue}
        const builder=new SavePartsBuilder(),patch={...builder.capture(state),slot:id,seq:++this.sequence}
        // Old storage remains the recovery copy until the migration transaction completes.
        await this.transport.send(patch)
        this.images[id]=patch
        this.storage.removeItem(saveSlotKey(id))
      }
    }
    this.storage.setItem(BACKEND_KEY,'indexed-v1')
  }

  read(id: SaveSlotId): string | null {return this.invalid.get(id) ?? (this.images[id] ? joinSave(this.images[id]) : null)}
  has(id: SaveSlotId): boolean {return this.invalid.has(id) || (!!this.images[id]&&!this.images[id].deleted)}
  prime(id: SaveSlotId,state: GameState): void {const b=new SavePartsBuilder();b.capture(state);this.builders.set(id,b)}
  private next(): number {return this.sequence=Math.max(this.sequence+1,Date.now()*1024)}
  private writeJournal(id:SaveSlotId,patch:SavePatch):void {
    const raw=JSON.stringify(patch)
    let durable=raw
    try {this.storage.setItem(journalKey(id),raw)} catch(error) {
      const e=error as {name?:string;code?:number}|null
      if(e?.name!=='QuotaExceededError' && e?.name!=='NS_ERROR_DOM_QUOTA_REACHED' && e?.code!==22 && e?.code!==1014)throw error
      // Compress only on quota failure; normal incremental saves stay lightweight.
      durable=pack(JOURNAL_PREFIX,raw)
      this.storage.setItem(journalKey(id),durable)
    }
    this.journalBytes.set(id,durable)
  }
  write(id: SaveSlotId,state: GameState,replace=false): void {
    const builder=replace ? new SavePartsBuilder() : this.builders.get(id)??new SavePartsBuilder()
    const changes=builder.capture(state)
    const old=this.pending.get(id)
    const patch:SavePatch={...changes,slot:id,seq:this.next(),records:{...old?.records,...changes.records}}
    // Keep failure atomic: no state/cache/identity adoption until the recovery record is durable.
    try {this.writeJournal(id,patch)} catch(error) {this.builders.delete(id);throw error}
    this.builders.set(id,builder);this.invalid.delete(id)
    const prior=this.images[id],records=prior?.records??{}
    Object.assign(records,patch.records)
    if(prior) {
      const keep=new Set(patch.designs)
      for(const did of prior.designs)if(!keep.has(did))delete records[`design:${did}`]
      for(let i=patch.album;i<prior.album;i++)delete records[`album:${i}`]
      for(let i=patch.steps;i<prior.steps;i++)delete records[`step:${i}`]
      if(!patch.draft)delete records.draft
    }
    this.images[id]={...patch,records}
    this.pending.set(id,patch);this.pump(id)
  }
  /** Explicit import may exceed journal quota: keep the old game until the full transaction commits. */
  async replace(id:SaveSlotId,state:GameState):Promise<void> {
    await this.flush()
    const builder=new SavePartsBuilder(),patch:SavePatch={...builder.capture(state),slot:id,seq:this.next()}
    await this.transport.send(patch)
    this.images[id]=patch;this.invalid.delete(id);this.builders.set(id,builder)
    try {this.storage.removeItem(journalKey(id));this.storage.removeItem(saveSlotKey(id))} catch(error){this.onError(error)}
  }
  remove(id: SaveSlotId): void {
    const patch:SavePatch={slot:id,seq:this.next(),root:'{}',records:{},designs:[],album:0,steps:0,draft:false,deleted:true}
    this.writeJournal(id,patch)
    this.builders.delete(id);this.invalid.delete(id);this.images[id]=patch
    this.pending.set(id,patch);this.pump(id)
  }
  private pump(id: SaveSlotId): void {
    if(this.writing.has(id))return
    const patch=this.pending.get(id);if(!patch)return
    const rawJournal=this.journalBytes.get(id)
    const job=this.transport.send(patch).then(()=>{
      if(this.pending.get(id)?.seq===patch.seq) {
        if(this.storage.getItem(journalKey(id))===rawJournal)this.storage.removeItem(journalKey(id))
        this.storage.removeItem(saveSlotKey(id));this.pending.delete(id);this.journalBytes.delete(id)
      }
    }).catch(error=>{this.onError(error);throw error}).finally(()=>{
      this.writing.delete(id)
    })
    this.writing.set(id,job)
    // Normal UI writes are fire-and-forget but failures stay recoverable and observable.
    void job.then(()=>this.pump(id),()=>{})
  }
  async flush(): Promise<void> {
    while(this.pending.size || this.writing.size) {
      for(const id of this.pending.keys())this.pump(id)
      await Promise.all(this.writing.values())
    }
  }
  infos(name:(id:SaveSlotId)=>string): SaveSlotInfo[] {
    return SAVE_SLOT_IDS.map(id=>{
      const info:SaveSlotInfo={id,name:name(id),exists:this.has(id),damaged:this.invalid.has(id),ward:1,playTime:0,designs:0,lastSeen:0}
      const image=this.images[id]
      if(image&&!image.deleted) {
        try {
          const root=JSON.parse(image.root)
          Object.assign(info,{ward:root.ward,playTime:root.life.playTime,designs:root.designOrder.length,lastSeen:root.lastSeen})
          if(root.speedrun)info.speedrun={time:root.speedrun.finishedAt??root.speedrun.elapsed,steps:image.steps,completed:root.speedrun.finishedAt!==undefined}
        } catch {info.damaged=true}
      }
      return info
    })
  }
  dispose(): void {this.transport.dispose()}
}
