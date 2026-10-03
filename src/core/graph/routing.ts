import type { Blueprint } from './types'

/** Old mergers exposed i1–i6. Their shared input keeps every existing wire and id. */
export function normalizeMergerInputs(bp: Blueprint): void {
  const mergers = new Set(bp.nodes.filter(n => n.type === 'merger').map(n => n.id))
  for (const n of bp.nodes) if (mergers.has(n.id) && n.cfg && 'n' in n.cfg) {
    const { n: _count, ...cfg } = n.cfg
    n.cfg = cfg
  }
  for (const link of bp.links) if (mergers.has(link.to) && /^i[1-6]$/.test(link.toPort)) link.toPort = 'in'
}
