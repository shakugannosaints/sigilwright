import type { GameState } from '../economy/types'
import { deserialize, pack, unpack } from './save'
import { saveHeader, saveSlotKey, SAVE_SLOT_IDS, type SaveSlotId, type SaveSlotInfo } from './slots'
import { BACKEND_KEY, journalKey, joinSave, mergeSave, validSaveManifest, SavePartsBuilder, type SaveImage, type SavePatch } from './parts'

type Storage = Pick<globalThis.Storage,'getItem'|'setItem'|'removeItem'>
const JOURNAL_PREFIX = 'SWJ1.'
const readJournal = (raw: string): SavePatch => JSON.parse(raw.startsWith(JOURNAL_PREFIX) ? unpack(JOURNAL_PREFIX,raw) : raw)
export interface SaveTransport { send(patch?: SavePatch, slot?: SaveSlotId): Promise<Record<number,SaveImage> | void>; dispose(): void }
export interface SaveUpdate { slot:SaveSlotId; phase:'saving'|'journal'|'saved'; lastSaved?:number }

/** Per slot: a durable mirror, at most one database job and one coalesced replacement. */
export class BackgroundSaves {
  private loaded = new Set<SaveSlotId>()
  private loading = new Map<SaveSlotId,Promise<void>>()
  private joined = new Map<SaveSlotId,{image:SaveImage;raw:string|null}>()
  private validated = new Map<SaveSlotId,{raw:string;state:GameState}>()
  private images: Record<number,SaveImage> = {}
  private invalid = new Map<number,string>()
  private damage = new Map<number,string>()
  private builders = new Map<number,SavePartsBuilder>()
  private pending = new Map<SaveSlotId,SavePatch>()
  private writing = new Map<SaveSlotId,Promise<void>>()
  private replacing = new Map<SaveSlotId,Promise<void>>()
  private journalBytes = new Map<SaveSlotId,string>()
  private journalSequence = new Map<SaveSlotId,number>()
  private exclusive = new Set<SaveSlotId>()
  private sequence = Date.now()*1024
  private disposed = false
  constructor(private storage:Storage,private transport:SaveTransport,private onError:(error:unknown,slot?:SaveSlotId)=>void=()=>{},private onUpdate:(update:SaveUpdate)=>void=()=>{},private decodeSave:(raw:string)=>Promise<GameState>=async raw=>{saveHeader(raw);return deserialize(raw)},private decodeJournal:(raw:string)=>Promise<SavePatch>=async raw=>readJournal(raw)) {}

  async initialize(active?:SaveSlotId): Promise<void> {
    this.images=await this.transport.send(undefined,active) as Record<number,SaveImage>
    if(this.disposed)throw new Error('save loading cancelled')
    for(const image of Object.values(this.images))if(Number.isSafeInteger(image.seq))this.sequence=Math.max(this.sequence,image.seq)
    for(const id of active===undefined?SAVE_SLOT_IDS:[active])await this.recover(id,this.decodeSave,this.decodeJournal)
    try {this.storage.setItem(BACKEND_KEY,'indexed-v1')} catch { /* Advisory marker, never a quota gate. */ }
  }

  /** Other slots retain only their manifest until a player selects or exports them. */
  async ensure(id:SaveSlotId,decodeSave=this.decodeSave,decodeJournal=this.decodeJournal):Promise<void> {
    if(this.loaded.has(id))return
    const existing=this.loading.get(id);if(existing)return existing
    const job=(async()=>{
      const images=await this.transport.send(undefined,id) as Record<number,SaveImage>
      if(this.disposed)throw new Error('save loading cancelled')
      if(images[id])this.images[id]=images[id];else delete this.images[id]
      this.joined.delete(id);this.validated.delete(id)
      if(Number.isSafeInteger(images[id]?.seq))this.sequence=Math.max(this.sequence,images[id].seq)
      await this.recover(id,decodeSave,decodeJournal)
    })()
    this.loading.set(id,job)
    try {await job} finally {this.loading.delete(id)}
  }
  private async checked(id:SaveSlotId,decode:(raw:string)=>Promise<GameState>):Promise<void> {
    const raw=this.imageRaw(id)
    if(raw!==null && this.validated.get(id)?.raw!==raw)this.validated.set(id,{raw,state:await decode(raw)})
  }
  /** Transfer the validated state once; mutable gameplay can never alter a cached snapshot. */
  async load(id:SaveSlotId,decodeSave=this.decodeSave,decodeJournal=this.decodeJournal):Promise<GameState|null> {
    await this.ensure(id,decodeSave,decodeJournal)
    const raw=this.read(id),cached=this.validated.get(id)
    this.validated.delete(id)
    return raw===null?null:cached?.raw===raw?cached.state:await decodeSave(raw)
  }
  private imageRaw(id:SaveSlotId):string|null {
    const image=this.images[id];if(!image)return null
    const cached=this.joined.get(id);if(cached?.image===image)return cached.raw
    const raw=joinSave(image);this.joined.set(id,{image,raw});return raw
  }
  /** Explicit compatibility recovery can read original bytes despite validation failure. */
  async recoveryRaw(id:SaveSlotId,decodeSave=this.decodeSave,decodeJournal=this.decodeJournal):Promise<string|null> {
    await this.ensure(id,decodeSave,decodeJournal)
    return this.invalid.get(id) ?? this.imageRaw(id)
  }
  private async recover(id:SaveSlotId,decodeSave:(raw:string)=>Promise<GameState>,decodeJournal:(raw:string)=>Promise<SavePatch>):Promise<void> {
    let cancelled=false
    try {
      const rawJournal=this.storage.getItem(journalKey(id))
      if(rawJournal!==null) {
        const patch=await decodeJournal(rawJournal)
        if(!validSaveManifest(patch) || patch.slot!==id || !patch.records || typeof patch.records!=='object' || Array.isArray(patch.records) || Object.values(patch.records).some(v=>typeof v!=='string'))throw new Error('unreadable save journal')
        this.sequence=Math.max(this.sequence,patch.seq)
        if(patch.seq>(this.images[id]?.seq??0)) {
          const recovered=mergeSave(this.images[id],patch)
          this.images[id]=recovered
          await this.checked(id,decodeSave)
          // The journal itself is durable even if replay into the database is temporarily blocked.
          try {await this.transport.send(patch)} catch(error) {
            this.pending.set(id,patch);this.journalBytes.set(id,rawJournal);this.journalSequence.set(id,patch.seq)
            this.onError(error,id)
          }
        }
        if(!this.pending.has(id)) {
          await this.checked(id,decodeSave)
          this.clearRecovery(id,rawJournal)
        }
      }
      const image=this.images[id]
      if(image)await this.checked(id,decodeSave)
      const legacy=this.storage.getItem(saveSlotKey(id))
      if(legacy!==null) {
        if(image){this.clearLegacy(id);return}
        let state:GameState
        try {state=await decodeSave(legacy)} catch(error) {this.invalid.set(id,legacy);throw error}
        const builder=new SavePartsBuilder(),patch={...builder.capture(state),slot:id,seq:this.next()}
        try {await this.transport.send(patch);this.clearLegacy(id)} catch(error) {this.pending.set(id,patch);this.onError(error,id)}
        // On migration failure, the untouched legacy bytes remain the durable recovery copy.
        this.images[id]={...patch,records:{...patch.records}};this.builders.set(id,builder)
        this.validated.set(id,{raw:this.imageRaw(id)!,state})
      }
    } catch(error) {
      cancelled=this.disposed||/cancelled|取消/.test(String(error))
      if(cancelled){this.joined.delete(id);this.validated.delete(id);this.invalid.delete(id);throw error}
      this.damage.set(id,String(error));this.onError(error,id)
    } finally {if(!cancelled)this.loaded.add(id)}
  }

  read(id:SaveSlotId):string|null {
    if(!this.loaded.has(id))throw new Error('save slot requires background loading')
    if(this.invalid.has(id))return this.invalid.get(id)!
    if(this.damage.has(id))throw new Error(this.damage.get(id))
    return this.imageRaw(id)
  }
  has(id:SaveSlotId):boolean {return (!this.loaded.has(id)&&(this.storage.getItem(saveSlotKey(id))!==null||this.storage.getItem(journalKey(id))!==null)) || this.damage.has(id) || this.invalid.has(id) || (!!this.images[id]&&!this.images[id].deleted)}
  prime(id:SaveSlotId,state:GameState):void {const b=new SavePartsBuilder();b.capture(state);this.builders.set(id,b)}
  private next():number {return this.sequence=Math.max(this.sequence+1,Date.now()*1024)}
  private writeJournal(id:SaveSlotId,patch:SavePatch):void {
    const raw=JSON.stringify(patch)
    let durable=raw
    try {this.storage.setItem(journalKey(id),raw)} catch(error) {
      const e=error as {name?:string;code?:number}|null
      if(e?.name!=='QuotaExceededError' && e?.name!=='NS_ERROR_DOM_QUOTA_REACHED' && e?.code!==22 && e?.code!==1014)throw error
      durable=pack(JOURNAL_PREFIX,raw);this.storage.setItem(journalKey(id),durable)
    }
    this.journalBytes.set(id,durable);this.journalSequence.set(id,patch.seq)
  }
  /** True means synchronous recovery persistence; false means awaiting the database transaction. */
  write(id:SaveSlotId,state:GameState,replace=false,databaseFallback=true):boolean {
    if(this.exclusive.has(id) || ((!this.loaded.has(id)||this.damage.has(id))&&!replace))throw new Error('save slot unavailable')
    const builder=replace?new SavePartsBuilder():this.builders.get(id)?.fork()??new SavePartsBuilder()
    const changes=builder.capture(state),old=this.pending.get(id)
    const patch:SavePatch={...changes,slot:id,seq:this.next(),records:{...old?.records,...changes.records}}
    this.prune(patch)
    let journal=true
    try {this.writeJournal(id,patch)} catch(error) {if(!databaseFallback)throw error;journal=false}
    // Tentative signatures are paired with all uncommitted records, so retries stay incremental.
    this.builders.set(id,builder)
    if(journal){this.adopt(id,patch);this.invalid.delete(id);this.damage.delete(id)}
    this.pending.set(id,patch)
    this.onUpdate({slot:id,phase:journal?'journal':'saving',...(journal?{lastSaved:state.lastSeen}:{})})
    this.pump(id)
    return journal
  }
  private prune(patch:SaveImage):void {
    const designs=new Set(patch.designs.map(id=>'design:'+id))
    for(const key of Object.keys(patch.records))if((key.startsWith('design:')&&!designs.has(key)) ||
      (key.startsWith('album:')&&Number(key.slice(6))>=patch.album) || (key.startsWith('step:')&&Number(key.slice(5))>=patch.steps) || (key==='draft'&&!patch.draft) || (key==='heritage'&&!patch.heritage))delete patch.records[key]
  }
  private adopt(id:SaveSlotId,patch:SavePatch):void {
    this.joined.delete(id);this.validated.delete(id);this.loaded.add(id)
    const prior=this.images[id],records=patch.deleted?{}:prior?.records??{}
    Object.assign(records,patch.records)
    const image={...patch,records},keep=new Set(patch.designs)
    if(prior && (!validSaveManifest(prior) || prior.designs.some(did=>!keep.has(did)) || prior.album>patch.album || prior.steps>patch.steps || (prior.draft&&!patch.draft) || prior.heritage&&!patch.heritage))this.prune(image)
    this.images[id]=image
  }
  /** Explicit recovery replaces only this slot and can bypass a failed previous write. */
  async replace(id:SaveSlotId,state:GameState):Promise<void> {
    const builder=new SavePartsBuilder(),patch:SavePatch={...builder.capture(state),slot:id,seq:this.next()}
    await this.commitReplacement(id,patch)
    this.builders.set(id,builder)
  }
  remove(id:SaveSlotId):void {
    if(this.loading.has(id))throw new Error('save slot busy')
    const patch=this.tombstone(id)
    // Synchronous callers may reload immediately, so deletion must have a durable journal.
    this.writeJournal(id,patch)
    this.joined.delete(id);this.validated.delete(id);this.loaded.add(id)
    this.builders.delete(id);this.invalid.delete(id);this.damage.delete(id);this.images[id]={...patch,records:{}}
    this.pending.set(id,patch);this.pump(id)
  }
  async removePersisted(id:SaveSlotId):Promise<void> {await this.commitReplacement(id,this.tombstone(id));this.builders.delete(id)}
  private tombstone(id:SaveSlotId):SavePatch {return {slot:id,seq:this.next(),root:'{}',records:{},designs:[],album:0,steps:0,draft:false,deleted:true}}
  private async commitReplacement(id:SaveSlotId,patch:SavePatch):Promise<void> {
    if(this.exclusive.has(id))throw new Error('save slot busy')
    this.exclusive.add(id)
    this.onUpdate({slot:id,phase:'saving'})
    const job=(async()=>{
      let original:string|null=null
      try {original=this.storage.getItem(journalKey(id))} catch { /* Database commit remains available. */ }
      await this.writing.get(id)?.catch(()=>{})
      await this.transport.send(patch)
      this.joined.delete(id);this.validated.delete(id);this.loaded.add(id)
      this.images[id]={...patch,records:{...patch.records}};this.invalid.delete(id);this.damage.delete(id);this.pending.delete(id)
      this.journalBytes.delete(id);this.journalSequence.delete(id)
      this.clearRecovery(id,original)
      this.onUpdate({slot:id,phase:'saved',lastSaved:patch.deleted?0:JSON.parse(patch.root).lastSeen})
    })()
    this.replacing.set(id,job)
    try {await job} finally {this.replacing.delete(id);this.exclusive.delete(id)}
  }
  private clearLegacy(id:SaveSlotId):void {try {this.storage.removeItem(saveSlotKey(id))} catch(error){this.onError(error,id)}}
  private clearRecovery(id:SaveSlotId,original:string|null|undefined):void {
    try {if(original!==undefined && this.storage.getItem(journalKey(id))===original)this.storage.removeItem(journalKey(id))} catch(error){this.onError(error,id)}
    this.clearLegacy(id)
  }
  private pump(id:SaveSlotId):void {
    if(this.disposed || this.writing.has(id) || this.exclusive.has(id))return
    const patch=this.pending.get(id);if(!patch)return
    const rawJournal=this.journalBytes.get(id)
    const job=this.transport.send(patch).then(()=>{
      if(this.disposed)return
      const latest=this.pending.get(id)
      if(!this.images[id] || this.images[id].seq<patch.seq)this.adopt(id,patch)
      if(latest?.seq===patch.seq) {
        this.invalid.delete(id);this.damage.delete(id);this.pending.delete(id)
        this.clearRecovery(id,rawJournal)
        this.journalBytes.delete(id);this.journalSequence.delete(id)
      }
      this.onUpdate({slot:id,phase:latest?.seq===patch.seq?'saved':this.journalSequence.get(id)===latest?.seq?'journal':'saving',lastSaved:patch.deleted?0:JSON.parse(patch.root).lastSeen})
    }).catch(error=>{if(!this.disposed)this.onError(error,id);throw error}).finally(()=>{this.writing.delete(id)})
    this.writing.set(id,job)
    void job.then(()=>this.pump(id),()=>{})
  }
  async flush(slot?:SaveSlotId):Promise<void> {
    const ids=slot?[slot]:SAVE_SLOT_IDS
    while(ids.some(id=>this.pending.has(id)||this.writing.has(id)||this.replacing.has(id))) {
      for(const id of ids)this.pump(id)
      await Promise.all(ids.flatMap(id=>[this.writing.get(id),this.replacing.get(id)]))
    }
  }
  infos(name:(id:SaveSlotId)=>string):SaveSlotInfo[] {
    return SAVE_SLOT_IDS.map(id=>{
      const info:SaveSlotInfo={id,name:name(id),exists:this.has(id),damaged:this.damage.has(id),damage:this.damage.get(id),ward:1,playTime:0,designs:0,lastSeen:0}
      info.deferred=!this.loaded.has(id)&&info.exists
      const image=this.images[id]
      if(image&&!image.deleted)try {
        const root=JSON.parse(image.root)
        Object.assign(info,{ward:root.ward,playTime:root.life.playTime,designs:root.designOrder.length,lastSeen:root.lastSeen})
        if(root.speedrun)info.speedrun={time:root.speedrun.finishedAt??root.speedrun.elapsed,steps:image.steps,completed:root.speedrun.finishedAt!==undefined}
      } catch(error) {info.damaged=true;info.damage=String(error)}
      return info
    })
  }
  dispose():void {this.disposed=true;this.transport.dispose()}
}
