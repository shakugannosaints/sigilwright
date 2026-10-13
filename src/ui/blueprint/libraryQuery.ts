import type { ElementId, SigilAnalysis } from '../../core/sigil/types'
import type Decimal from 'break_eternity.js'

export interface LibraryQuery {
  kind: 'all' | SigilAnalysis['kind']
  elements: ElementId[]
  sort: 'saved' | 'desc' | 'asc'
}

export const defaultLibraryQuery = (): LibraryQuery => ({ kind: 'all', elements: [], sort: 'saved' })

/** Scope first, then apply the existing category/element filters and output ordering. */
export function scopeLibrary<T extends { design: { folderId?: string } }>(entries: readonly T[], scope: string): T[] {
  return entries.filter(({ design }) => scope === 'all' || (scope === 'unfiled' ? !design.folderId : design.folderId === scope))
}

/** Derive a view without changing the saved order. Missing analyses remain visible in the full library. */
export function queryLibrary<T extends { analysis?: Pick<SigilAnalysis, 'kind' | 'output' | 'm'>; rate: Decimal; rates?: Partial<Record<ElementId, Decimal>> }>(entries: readonly T[], query: LibraryQuery, includeUnknown=false): T[] {
  const rows = entries.filter(({ analysis: a, rates }) =>
    (includeUnknown && !a) || (query.kind === 'all' || a?.kind === query.kind) &&
    (query.elements.length === 0 || query.elements.some(e => rates?.[e] ? rates[e]!.gt(0) : (a?.output[e] ?? 0) > 0)),
  )
  if (query.sort !== 'saved') {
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
