import { useState } from 'react'
import type { AmplifierInkBonus, CoreInkBonus } from '../../core/ink/types'
import { fmtMul, type NumberFormat } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { Help } from '../kit/Tip'
import { ELEMENTS } from '../../core/sigil/types'
import { amplifierElementMultiplier } from '../../content/economy/nodes'

export function AmplifierInkBreakdown({ bonus, m, pending, nf, focus }: {
  bonus: AmplifierInkBonus; m: number; pending: boolean; nf: NumberFormat; focus: (ids?: string[]) => void
}) {
  useLocale()
  const [open, setOpen] = useState(true)
  return <details className="an-bonus-section" data-testid="amplifier-ink-breakdown" aria-busy={pending} open={open}
    onToggle={e => { if (e.target === e.currentTarget) { setOpen(e.currentTarget.open); if (!e.currentTarget.open) focus() } }}>
    <summary className="eyebrow an-eyebrow">{t('studio.ink.amp.title')}{' '}
      <span onClickCapture={e => e.preventDefault()}><Help title={t('studio.ink.amp.title')} article="ink-bonus">{t('studio.ink.amp.help')}</Help></span>
    </summary>
    {open && <div className="an-bonus-sources">{ELEMENTS.map(element => <button key={element}
      className="an-sub-reference an-ink-row" disabled={pending} data-ink-element={element}
      onPointerEnter={() => !pending && focus(bonus.shapeIds)} onPointerLeave={() => focus()}
      onFocus={() => !pending && focus(bonus.shapeIds)} onBlur={() => focus()} onClick={() => !pending && focus(bonus.shapeIds)}>
      <span className="an-ink-core"><span>{t(`res.${element}`)}</span>
        <span className="dim">{t('studio.ink.amp.gain')} {pending ? '…' : fmtMul(bonus.gain[element], nf)}</span></span>
      <span className="mono gold">{pending ? '…' : fmtMul(amplifierElementMultiplier({ m, economy: { amplifierInk: bonus } }, element), nf)}</span>
    </button>)}</div>}
  </details>
}

export function InkBreakdown({ bonuses, pending, nf, focus }: {
  bonuses: CoreInkBonus[]; pending: boolean; nf: NumberFormat; focus: (ids?: string[]) => void
}) {
  useLocale()
  const [open, setOpen] = useState(true), [page, setPage] = useState(0)
  const pages = Math.ceil(bonuses.length / 20), current = Math.min(page, Math.max(0, pages - 1))
  if (!bonuses.length) return null
  return <details className="an-bonus-section" data-testid="ink-breakdown" aria-busy={pending} open={open}
    onToggle={e => { if (e.target === e.currentTarget) { setOpen(e.currentTarget.open); if (!e.currentTarget.open) focus() } }}>
    <summary className="eyebrow an-eyebrow">{t('studio.ink.title')} <span className="mono">{t('studio.ink.summary', { n: bonuses.length })}</span>{' '}
      <span onClickCapture={e => e.preventDefault()}><Help title={t('studio.ink.title')} article="ink-bonus">{t('studio.ink.help')}</Help></span>
    </summary>
    {open && <>
      <div className="an-bonus-sources">
        {bonuses.slice(current * 20, (current + 1) * 20).map(bonus => {
          const highlight = () => { if (!pending) focus(bonus.shapeIds) }
          return <button key={`${bonus.coreId}:${bonus.kind}`} className="an-sub-reference an-ink-row" disabled={pending}
            data-ink-core={bonus.coreId} data-ink-kind={bonus.kind} data-ink-multiplier={bonus.multiplier}
            onPointerEnter={highlight} onPointerLeave={() => focus()} onFocus={highlight} onBlur={() => focus()} onClick={highlight}>
            <span className="an-ink-core">
              <span>{bonus.index ? t('studio.geometry.coreIndex', { n: bonus.index, element: t(`res.${bonus.element}`) }) : t(`res.${bonus.element}`)}</span>
              <span className="dim">{t(bonus.kind === 'color' ? 'studio.ink.color' : bonus.kind === 'geometry' || bonus.kind === 'harmonization' ? `studio.ink.${bonus.kind}` : `ink.sub.${bonus.kind}`)}</span>
            </span>
            <span className="mono gold">{pending ? '…' : fmtMul(bonus.multiplier, nf)}</span>
          </button>
        })}
      </div>
      {pages > 1 && <div className="an-sub-pages">
        <button className="btn sm" disabled={!current} onClick={() => { focus(); setPage(current - 1) }}>{t('studio.geometry.previousPage')}</button>
        <span className="mono">{current + 1} / {pages}</span>
        <button className="btn sm" disabled={current + 1 >= pages} onClick={() => { focus(); setPage(current + 1) }}>{t('studio.geometry.nextPage')}</button>
      </div>}
    </>}
  </details>
}
