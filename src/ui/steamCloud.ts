import { openSaveDatabase, readSaveImages, writeSavePatch } from '../core/save/indexed'
import { joinSave, validSaveManifest, type SaveImage } from '../core/save/parts'
import { SAVE_SLOT_IDS, saveSlotKey, type SaveSlotId } from '../core/save/slots'
import { desktop } from './desktop'

const synced = new Map<SaveSlotId, number>()
const unreadable = new Set<SaveSlotId>()

/** Steam restores these files before launch. IndexedDB remains the live store. */
export async function restoreSteamCloud(validate: (raw: string) => Promise<unknown>): Promise<void> {
  const cloud = desktop?.cloud
  if (!cloud) return
  const db = await openSaveDatabase()
  try {
    const local = await readSaveImages(db, 0)
    for (const slot of SAVE_SLOT_IDS) {
      try {
        const raw = await cloud.read(slot)
        if (raw === null) continue
        const image = JSON.parse(raw) as SaveImage
        if (!validSaveManifest(image) || !image.records || Array.isArray(image.records) ||
            typeof image.records !== 'object' || Object.values(image.records).some(value => typeof value !== 'string')) {
          throw new Error('Unreadable Steam Cloud save')
        }
        synced.set(slot, image.seq)
        if (local[slot]?.seq >= image.seq) continue
        // Keep a legacy save available to the normal migration path.
        if (!local[slot] && localStorage.getItem(saveSlotKey(slot)) !== null) continue
        const save = joinSave(image)
        if (save !== null) await validate(save)
        await writeSavePatch(db, { ...image, slot })
      } catch (error) {
        unreadable.add(slot)
        console.warn('[steam cloud] Could not restore slot', slot, error)
      }
    }
  } finally { db.close() }
}

/** Checkpoint only committed saves and tombstones, without Chromium profile data. */
export async function checkpointSteamCloud(): Promise<void> {
  const cloud = desktop?.cloud
  if (!cloud) return
  const db = await openSaveDatabase()
  try {
    const local = await readSaveImages(db, 0)
    for (const slot of SAVE_SLOT_IDS) {
      if (!local[slot] || local[slot].damage || unreadable.has(slot) || local[slot].seq <= (synced.get(slot) ?? 0)) continue
      const image = (await readSaveImages(db, slot))[slot]
      if (image.damage) continue
      await cloud.write(slot, JSON.stringify(image))
      synced.set(slot, image.seq)
    }
  } finally { db.close() }
}
