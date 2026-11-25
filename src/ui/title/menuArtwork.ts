import type { Game } from '../../core/economy/game'
import type { Design } from '../../core/economy/types'
import type { SigilDoc } from '../../core/sigil/types'
import type { SaveSlotId } from '../../core/save/slots'
import { geometryCacheRecord } from '../geometryCacheRecord'
import { SIGIL_APPEARANCE } from '../sigil/appearance'
import type { Skin } from '../skin'

const simplePrimitives = new Set(['circle','tri','itri','square','pent','hex','star','segment','ray'])
const maxPngLength = 128 * 1024
const cacheKey = (slot: SaveSlotId) => 'title-cover-' + slot
const stamp = (d: Design, skin: Skin) => [SIGIL_APPEARANCE.version, skin, d.id, d.created, d.updated, d.rev].join('|')

/** Inspect array lengths before touching their contents. Curves, area paints and nested DAGs use finished images only. */
export function canDrawMenuDoc(doc: SigilDoc) {
  return doc.shapes.length > 0 && doc.shapes.length <= 18 && !doc.areaPaint?.fills.length
    && (doc.paint?.bands.length ?? 0) <= 8 && (doc.ins?.text.length ?? 0) <= 32
    && doc.shapes.every(s => simplePrimitives.has(s.prim) && (s.ink?.length ?? 0) <= 4 && (s.paint?.length ?? 0) <= 4)
}

export function keepMenuBitmap(slot: SaveSlotId, design: Design, skin: Skin, href: string, references: string) {
  if (href.length > maxPngLength || references.length > 16_384) return
  // One disposable record per slot, outside player saves and their recovery journals.
  void geometryCacheRecord(cacheKey(slot), {stamp:stamp(design,skin), href, references})
    .catch(() => { /* Storage can be denied or full. The completed library thumbnail is already visible. */ })
}

export interface MenuArtwork { design: Design; href?: string }
export async function findMenuArtwork(owner: Game, slot: SaveSlotId, skin: Skin): Promise<MenuArtwork | undefined> {
  const {designOrder,designs} = owner.state
  const latest = designs[designOrder[designOrder.length-1]]
  if (!latest) return
  if (canDrawMenuDoc(latest.doc)) return {design:latest}
  const record = await geometryCacheRecord(cacheKey(slot)).catch(() => undefined) as
    {stamp?:unknown; href?:unknown; references?:unknown} | undefined
  if (record?.stamp === stamp(latest,skin) && typeof record.href === 'string' && record.href.length <= maxPngLength
    && record.href.startsWith('data:image/png;base64,') && typeof record.references === 'string' && record.references.length <= 16_384
    && (record.references === '' || record.references === owner.designsKey())) {
    return {design:latest,href:record.href}
  }
  for (let i=designOrder.length-2; i>=Math.max(0,designOrder.length-8); i--) {
    const candidate=designs[designOrder[i]]
    if (canDrawMenuDoc(candidate.doc)) return {design:candidate}
  }
}
