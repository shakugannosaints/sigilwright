import type { ElementId, SigilAnalysis } from '../../core/sigil/types'
import type Decimal from 'break_eternity.js'

export interface LibraryQuery {
  kind: 'all' | SigilAnalysis['kind']
  elements: ElementId[]
  sort: 'saved' | 'desc' | 'asc'
}

export const defaultLibraryQuery = (): LibraryQuery => ({ kind: 'all', elements: [], sort: 'saved' })

/** Derive a view without changing the saved order. Missing analyses remain visible in the full library. */
export function queryLibrary<T extends { analysis?: SigilAnalysis; rate: Decimal }>(entries: readonly T[], query: LibraryQuery): T[] {
  const rows = entries.filter(({ analysis: a }) =>
    (query.kind === 'all' || a?.kind === query.kind) &&
    (query.elements.length === 0 || query.elements.some(e => (a?.output[e] ?? 0) > 0)),
  )
  if (query.sort !== 'saved') {
    const direction = query.sort === 'desc' ? -1 : 1
    const rank = (a?: SigilAnalysis) => a?.kind === 'generator' ? 0 : a?.kind === 'amplifier' ? 1 : 2
    rows.sort((a, b) => {
      const group = rank(a.analysis) - rank(b.analysis)
      if (group) return group
      const cmp = a.analysis?.kind === 'amplifier' && b.analysis?.kind === 'amplifier'
        ? a.analysis.m - b.analysis.m : a.rate.cmp(b.rate)
      return direction * cmp
    })
  }
  return rows
}
