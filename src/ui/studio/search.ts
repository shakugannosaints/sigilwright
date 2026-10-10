import { R } from '../../core/registry'
import type { Core, ShapeDef, SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { listSeparator, t } from '../../i18n'
import type { SearchItem } from '../kit/PageSearch'

export const shapeLabel = (shape: ShapeDef): string => `${shape.name || t(R.primitives.must(shape.prim).nameKey)} #${shape.seq}`
export function coreLabels(core: Core, byId: Map<string, ShapeDef>): string {
  const ids = core.sourceShapeId ? [core.sourceShapeId] : core.shapeIds
  const names = ids.map(id => byId.get(id)).filter((s): s is ShapeDef => !!s).map(shapeLabel)
  return names.slice(0, 3).join(listSeparator()) + (names.length > 3 ? t('search.moreShapes', { n: names.length }) : '')
}
export function relatedCoreIndices(analysis: SigilAnalysis, ids: readonly string[]): number[] {
  if (!ids.length) return []
  const set = new Set(ids)
  return analysis.cores.flatMap((c, i) => c.core.shapeIds.some(id => set.has(id)) || c.core.sourceShapeId && set.has(c.core.sourceShapeId) ? [i] : [])
}
export function studioSearchItems(doc: SigilDoc, analysis: SigilAnalysis, selectShape: (id: string) => void, selectCore: (id: string) => void): SearchItem[] {
  const byId = new Map(doc.shapes.map(s => [s.id, s]))
  return [
    ...doc.shapes.map(s => ({ id: `shape:${s.id}`, label: shapeLabel(s), detail: `${t(R.primitives.must(s.prim).nameKey)}${s.guide ? ` · ${t('studio.act.guide')}` : ''}`,
      text: `${s.id} ${s.prim}`, select: () => selectShape(s.id) })),
    ...analysis.cores.map((c, i) => ({ id: `core:${c.core.id}`, label: t('studio.geometry.coreIndex', { n: i + 1, element: `res.${c.core.element}` }),
      detail: `${t(R.rules.get(c.core.rule)?.nameKey ?? 'studio.phase.core')} · ${coreLabels(c.core, byId)}`,
      text: `${t('studio.geometry.coreMark', { n: i + 1 }).replace(/\s/g, '')} ${c.core.shapeIds.map(id => { const s = byId.get(id); return s ? `${shapeLabel(s)} ${t(R.primitives.must(s.prim).nameKey)}` : '' }).join(' ')}`,
      select: () => selectCore(c.core.id) })),
  ]
}
