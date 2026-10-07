import { SCHEMA } from '../economy/state'
import { readStoredSpeedrun } from './save'

export const SAVE_SLOT_IDS = [1, 2, 3] as const
export type SaveSlotId = typeof SAVE_SLOT_IDS[number]
export const LEGACY_SAVE_KEY = 'sigilwright.save.v1'
const ACTIVE_KEY = 'sigilwright.save.active.v1'
const NAMES_KEY = 'sigilwright.save.names.v1'

/** Slot 1 keeps the original key, so existing saves need no copy or migration. */
export const saveSlotKey = (id: SaveSlotId): string => id === 1 ? LEGACY_SAVE_KEY : `sigilwright.save.slot${id}.v1`
export const guideSlotKey = (id: SaveSlotId): string => id === 1 ? 'sigilwright.guide.min' : `sigilwright.guide.slot${id}.min`
export const isSaveSlotId = (id: number): id is SaveSlotId => (SAVE_SLOT_IDS as readonly number[]).includes(id)

export interface SaveSlotInfo {
  id: SaveSlotId
  name: string
  exists: boolean
  damaged: boolean
  damage?: string
  unavailable?: boolean
  loading?: boolean
  deferred?: boolean
  ward: number
  playTime: number
  designs: number
  lastSeen: number
  speedrun?: { time: number; steps: number; completed: boolean }
}
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Check the envelope before a save can replace the active game. */
export function saveHeader(raw: string): Record<string, unknown> {
  const j = JSON.parse(raw)
  const schema = Number(j?.schema ?? 1)
  if (!j || typeof j !== 'object' || Array.isArray(j) || !Number.isInteger(schema) || schema < 1 || schema > SCHEMA ||
    !j.life || !j.res || !Array.isArray(j.designOrder) || !j.designs || !Array.isArray(j.blueprint?.nodes)) throw new Error('unreadable save')
  const speedrun = readStoredSpeedrun(j.speedrun)
  return speedrun ? { ...j, speedrun } : j
}

/** The active ID is local to this page; another tab cannot redirect its autosave. */
export class SaveSlots {
  private selected: SaveSlotId = 1
  constructor(private readonly storage: Storage) {
    try {
      const id = Number(storage.getItem(ACTIVE_KEY))
      if (isSaveSlotId(id)) this.selected = id
    } catch { /* Keep slot 1 while browser storage is unavailable. */ }
  }
  get active(): SaveSlotId { return this.selected }
  read(id = this.selected): string | null { return this.storage.getItem(saveSlotKey(id)) }
  write(raw: string, id = this.selected): void { this.storage.setItem(saveSlotKey(id), raw) }
  select(id: SaveSlotId): void {
    if (!isSaveSlotId(id)) throw new Error('slot')
    this.storage.setItem(ACTIVE_KEY, String(id))
    this.selected = id
  }
  private names(): Partial<Record<SaveSlotId, string>> {
    try {
      const j = JSON.parse(this.storage.getItem(NAMES_KEY) ?? '{}')
      return Object.fromEntries(SAVE_SLOT_IDS.map(id => [id, typeof j?.[id] === 'string' ? j[id].slice(0, 24) : '']))
    } catch { return {} }
  }
  name(id: SaveSlotId): string { return this.names()[id] ?? '' }
  rename(id: SaveSlotId, name: string): void {
    this.storage.setItem(NAMES_KEY, JSON.stringify({ ...this.names(), [id]: name.trim().slice(0, 24) }))
  }
  remove(id: SaveSlotId): void {
    this.storage.removeItem(saveSlotKey(id))
    this.storage.removeItem(guideSlotKey(id))
  }
  list(): SaveSlotInfo[] {
    return SAVE_SLOT_IDS.map(id => {
      const info: SaveSlotInfo = { id, name: this.name(id), exists: false, damaged: false, ward: 1, playTime: 0, designs: 0, lastSeen: 0 }
      try {
        const raw = this.read(id)
        if (raw === null) return info
        info.exists = true
        if(raw.length>1_000_000)throw new Error('save metadata requires background loading')
        const j = saveHeader(raw)
        const life = j.life as { playTime?: number }
        info.ward = Math.max(1, Number(j.ward) || 1)
        info.playTime = Math.max(0, Number(life.playTime) || 0)
        info.designs = (j.designOrder as unknown[]).length
        info.lastSeen = Number(j.lastSeen) || 0
        const run = j.speedrun as { version?: number; elapsed?: number; finishedAt?: number; steps?: unknown[] } | undefined
        if (run) info.speedrun = { time: run.finishedAt ?? run.elapsed ?? 0, steps: run.steps?.length ?? 0, completed: run.finishedAt !== undefined }
      } catch { info.damaged = true }
      return info
    })
  }
}
