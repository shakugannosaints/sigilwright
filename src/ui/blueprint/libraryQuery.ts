import type { ElementId, SigilAnalysis } from '../../core/sigil/types'
import type Decimal from 'break_eternity.js'

export interface LibraryQuery {
  kind: 'all' | SigilAnalysis['kind']
  elements: ElementId[]
  sort: 'saved' | 'recent' | 'desc' | 'asc'
}

export const defaultLibraryQuery = (): LibraryQuery => ({ kind: 'all', elements: [], sort: 'saved' })

export function groupLibrary<T extends { design: { folderId?: string; updated: number } }>(
  entries: readonly T[], folders: readonly { id: string; name: string }[], sort: LibraryQuery['sort'],
) {
  const groups = [...folders, { id: 'unfiled', name: '' }].map(folder => ({ ...folder, rows: [] as T[] }))
  const byId = new Map(groups.map(group => [group.id, group]))
  for (const entry of entries) byId.get(entry.design.folderId ?? 'unfiled')!.rows.push(entry)
  if (sort === 'recent') {
    for (const group of groups) group.rows.sort((a, b) => b.design.updated - a.design.updated)
    groups.sort((a, b) => (b.rows[0]?.design.updated ?? 0) - (a.rows[0]?.design.updated ?? 0))
  }
  return groups
}

/** Derive a view without changing the saved order. Missing analyses remain visible in the full library. */
export function queryLibrary<T extends { analysis?: Pick<SigilAnalysis, 'kind' | 'output' | 'm'>; rate: Decimal; rates?: Partial<Record<ElementId, Decimal>> }>(entries: readonly T[], query: LibraryQuery, includeUnknown=false): T[] {
  const rows = entries.filter(({ analysis: a, rates }) =>
    (includeUnknown && !a) || (query.kind === 'all' || a?.kind === query.kind) &&
    (query.elements.length === 0 || query.elements.some(e => rates?.[e] ? rates[e]!.gt(0) : (a?.output[e] ?? 0) > 0)),
  )
  if (query.sort === 'desc' || query.sort === 'asc') {
    const direction = query.sort === 'desc' ? -1 : 1
    const rank = (a?: Pick<SigilAnalysis, 'kind'>) => a?.kind === 'generator' ? 0 : a?.kind === 'amplifier' ? 1 : 2
    const rate = (entry: T) => query.elements.length && entry.rates
      ? query.elements.reduce((sum, e) => sum.add(entry.rates?.[e] ?? 0), entry.rate.mul(0)) : entry.rate
    rows.sort((a, b) => {
      const group = rank(a.analysis) - rank(b.analysis)
      if (group) return group
      const cmp = a.analysis?.kind === 'amplifier' && b.analysis?.kind === 'amplifier'
        ? a.analysis.m - b.analysis.m : rate(a).cmp(rate(b))
      return direction * cmp
    })
  }
  return rows
}
