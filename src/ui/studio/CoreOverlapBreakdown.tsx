import { useState } from 'react'
import type { CoreOverlap } from '../../core/sigil/overlap'
import { overlapHighlights } from '../../core/sigil/overlap'
import type { SigilAnalysis } from '../../core/sigil/types'
import { fmtPct } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { Help } from '../kit/Tip'

export function CoreOverlapBreakdown({ overlap, analysis, pending, focus }: {
  overlap: CoreOverlap; analysis?: SigilAnalysis; pending: boolean; focus: (ids?: string[]) => void
}) {
  useLocale()
  const [open, setOpen] = useState(false), [page, setPage] = useState(0)
  const pages = Math.ceil(overlap.cores.length / 20), current = Math.min(page, Math.max(0, pages - 1))
  if (!overlap.cores.length) return null
  return <details className="an-bonus-section" data-testid="core-overlap" aria-busy={pending}
    onToggle={e => { if (e.target === e.currentTarget) { setOpen(e.currentTarget.open); if (!e.currentTarget.open) focus() } }}>
    <summary className="eyebrow an-eyebrow">{t('studio.overlap.title')}
      <span className="mono">{t('studio.overlap.summary', { n: overlap.taxed, total: overlap.cores.length })}</span>
      <Help title={t('studio.overlap.title')} article="overlap" section="counting">{t('studio.overlap.brief')}</Help>
    </summary>
    {open && <>
      <div className="an-bonus-sources">
        {overlap.cores.slice(current * 20, (current + 1) * 20).map((core, i) => {
          const highlight = () => { if (!pending) focus(analysis ? overlapHighlights(analysis.cores.map(c => c.core), core.coreIds) : core.shapeIds) }
          return <button key={core.coreIds[0]} className="an-sub-reference an-overlap-row" disabled={pending}
            data-overlap-count={core.count} data-overlap-efficiency={core.efficiency}
            onPointerEnter={highlight} onPointerLeave={() => focus()} onFocus={highlight} onBlur={() => focus()} onClick={highlight}>
            <span>{t('studio.geometry.coreIndex', { n: current * 20 + i + 1, element: core.elements.map(e => t(`res.${e}`)).join(' / ') })}</span>
            <span className={`mono ${core.efficiency < 1 ? 'warn' : ''}`}>
              {t('studio.overlap.value', { n: core.count, efficiency: fmtPct(core.efficiency) })}
            </span>
          </button>
        })}
      </div>
      {pages > 1 && <div className="an-sub-pages">
        <button className="btn sm" disabled={!current} onClick={() => setPage(current - 1)}>{t('studio.geometry.previousPage')}</button>
        <span className="mono">{current + 1} / {pages}</span>
        <button className="btn sm" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>{t('studio.geometry.nextPage')}</button>
      </div>}
    </>}
  </details>
}
