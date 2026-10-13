import type { AlbumEntry, GameState } from '../../core/economy/types'
import { buildDesignPackage, DesignPackageError } from '../../core/save/designPackage'
import { albumArtwork } from '../album/artwork'

export type ShareTarget = { designId: string } | { albumId: string }

/** Capture one document graph for every format. Album roots always use the
 * collected document, even if the original design was edited or deleted. */
export function captureShare(state: Pick<GameState, 'designs' | 'album'>, target: ShareTarget) {
  const entry = 'albumId' in target ? state.album.find(e => e.id === target.albumId) : undefined
  const id = 'designId' in target ? target.designId : entry?.did
  const work = entry ?? (id ? state.designs[id] : undefined)
  if (!work || !id) throw new DesignPackageError('missing', id)
  const bundle = buildDesignPackage({ designs: { ...state.designs, [id]: work } }, [id], work.name, 'design')
  const library = new Map(bundle.designs.map(d => [`d${d.id}`, d.doc]))
  const doc = library.get(`d${bundle.roots[0]}`)!
  let art: ReturnType<typeof albumArtwork> | undefined
  const recognition: Pick<AlbumEntry, 'P' | 'stage'> | undefined = entry ? { P: entry.P, stage: entry.stage } : undefined
  return { name: work.name, bundle, get art() { return art ??= albumArtwork(doc, key => library.get(key)) }, recognition }
}
export type ShareSource = ReturnType<typeof captureShare>
