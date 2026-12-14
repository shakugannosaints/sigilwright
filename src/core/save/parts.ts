import type { GameState } from '../economy/types'
import type { SigilDoc } from '../sigil/types'
import { serialize } from './save'
import { checkSaveText, SAVE_TEXT_LIMIT } from './limits'

export interface SaveParts { root: string; designs: string[]; album: number; steps: number; draft: boolean; drafts?: number[]; worldEnding?: boolean; heritage?: boolean }
export interface SaveImage extends SaveParts { records: Record<string, string>; seq: number; deleted?: boolean; damage?: string }
export interface SavePatch extends SaveImage { slot: number }
export const journalKey = (slot: number) => `sigilwright.save.journal.slot${slot}.v1`
export const BACKEND_KEY = 'sigilwright.save.backend.v1'

const documentIds = new WeakMap<SigilDoc, number>()
let nextDocumentId = 0
function documentId(doc: SigilDoc): number {
  let id = documentIds.get(doc)
  if (id === undefined) { id = ++nextDocumentId; documentIds.set(doc, id) }
  return id
}
/** Published bodies are immutable. Include metadata and historical editions so
 * even a replacement with the same numeric revision invalidates the signature. */
export function designLibraryKey(designs: GameState['designs']): string {
  return JSON.stringify(Object.entries(designs).map(([id, { doc, history, ...metadata }]) =>
    [id, metadata, documentId(doc), history.map(({ doc, rev, at }) => [documentId(doc), rev, at])]))
}

/** Compare immutable geometry by identity; mutable scalar metadata by value. */
export class SavePartsBuilder {
  private signatures = new Map<string, unknown[]>()
  private steps?: NonNullable<GameState['speedrun']>['steps']
  private stepCount = 0
  /** Capture into a checkpoint; failed persistence must not advance the accepted signatures. */
  fork(): SavePartsBuilder {
    const next=new SavePartsBuilder()
    next.signatures=new Map(this.signatures);next.steps=this.steps;next.stepCount=this.stepCount
    return next
  }
  capture(state: GameState): Omit<SaveImage, 'seq'> {
    const records: Record<string, string> = {}
    const record = (key: string, value: object | undefined, signature: unknown[]) => {
      const old = this.signatures.get(key)
      if (!old || old.length !== signature.length || old.some((v,i) => v !== signature[i])) {
        records[key] = JSON.stringify(value ?? null)
        this.signatures.set(key, signature)
      }
    }
    const designs = Object.keys(state.designs)
    const current=new Set(designs.map(id=>`design:${id}`))
    for(const key of this.signatures.keys())if((key.startsWith('design:')&&!current.has(key))||(key.startsWith('album:')&&Number(key.slice(6))>=state.album.length))this.signatures.delete(key)
    for (const id of designs) {
      const d = state.designs[id]
      record(`design:${id}`, d, [d.doc,d.rev,d.name,d.folderId,d.created,d.updated,d.history,d.history.length,d.unresolved])
    }
    const draft = state.studioDraft
    if(state.heritage)record('heritage', state.heritage, [state.heritage])
    record('draft', draft, [draft?.doc,draft?.designId,draft?.folderId,draft?.name,draft?.trial,draft?.solveEnabled,draft?.editor])
    state.album.forEach((a,i) => record(`album:${i}`, a, Object.values(a)))
    const run = state.speedrun
    if (run?.steps !== this.steps || (run?.steps.length ?? 0) < this.stepCount) this.stepCount = 0
    if (run) for (let i=this.stepCount;i<run.steps.length;i++) records[`step:${i}`] = JSON.stringify(run.steps[i])
    this.steps = run?.steps; this.stepCount = run?.steps.length ?? 0
    // Decimal conversion remains identical to exports, without library/history traversal.
    const root = JSON.parse(serialize({ ...state, designs: {}, album: [], studioDraft: undefined, speedrun: undefined, heritage: undefined }))
    if (run) root.speedrun = {version:run.version,economyVersion:run.economyVersion,elapsed:run.elapsed,finishedAt:run.finishedAt,steps:[]}
    return {root:JSON.stringify(root),designs,album:state.album.length,steps:this.stepCount,draft:!!draft,...(state.heritage?{heritage:true}:{}),records}
  }
}

/** Used only at load/import/slot boundaries, never in the frequent save path. */
export function joinSave(image: SaveImage): string | null {
  if(image.damage)throw new Error(image.damage)
  if(!validSaveManifest(image))throw new Error('unreadable save manifest')
  if (image.deleted) return null
  let size=image.root.length
  checkSaveText(image.root)
  for(const raw of Object.values(image.records)) {size+=raw.length;if(size>SAVE_TEXT_LIMIT)throw new Error('save records exceed loading limit')}
  // A corrupt count must fail before allocating an enormous array.
  const count=Object.keys(image.records).length
  if(image.designs.length>count || image.album>count || image.steps>count)throw new Error('missing save records')
  const root = JSON.parse(image.root)
  const read = (key: string) => {
    if (!(key in image.records)) throw new Error(`missing save record ${key}`)
    return JSON.parse(image.records[key])
  }
  root.designs = Object.fromEntries(image.designs.map(id => [id,read(`design:${id}`)]))
  root.album = Array.from({length:image.album},(_,i)=>read(`album:${i}`))
  if (image.worldEnding) root.worldEnding=read('world-ending')
  if (image.draft) root.studioDraft = read('draft')
  if (image.heritage) root.heritage = read('heritage')
  if (image.drafts) root.studioDrafts = Object.fromEntries(image.drafts.map(dim=>[String(dim),read(`draft:${dim}`)]))
  if (root.speedrun) root.speedrun.steps = Array.from({length:image.steps},(_,i)=>read(`step:${i}`))
  return JSON.stringify(root)
}

export function validSaveManifest(value: unknown): value is SaveParts & {seq:number;deleted?:boolean} {
  const v=value as SaveImage|null
  return !!v && typeof v.root==='string' && Number.isSafeInteger(v.seq) && v.seq>=0 &&
    Array.isArray(v.designs) && v.designs.every(id=>typeof id==='string') &&
    Number.isSafeInteger(v.album) && v.album>=0 && Number.isSafeInteger(v.steps) && v.steps>=0 &&
    typeof v.draft==='boolean' && (v.heritage===undefined||typeof v.heritage==='boolean') && (v.worldEnding===undefined||typeof v.worldEnding==='boolean') && (v.drafts===undefined || Array.isArray(v.drafts) && v.drafts.length<=2 && new Set(v.drafts).size===v.drafts.length && v.drafts.every(d=>d===2||d===3)) && (v.deleted===undefined || typeof v.deleted==='boolean')
}

export function mergeSave(base: SaveImage | undefined, patch: SaveImage): SaveImage {
  return {...patch,records:patch.deleted ? {} : {...base?.records,...patch.records}}
}
