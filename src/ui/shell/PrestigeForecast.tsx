import { useEffect, useRef } from 'react'
import { R } from '../../core/registry'
import { fmt, fmtMul } from '../../core/math/format'
import type { ResetLayer } from '../../core/economy/reset'
import { listSeparator, fmtDuration, t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useUI } from '../store'
import { Help } from '../kit/Tip'
import { modValue } from '../../core/stats/stats'
import { useRecoveryEstimate } from './useRecoveryEstimate'
import { previewInvestment } from './prestige-investment'
import { useShellDisplay } from './ShellDisplay'

/** Shared live explanation beside buttons and inside their confirmation. */
export function PrestigeForecast({ layer }: { layer: ResetLayer }) {
  useLocale()
  const owner = game
  const shell = useShellDisplay()
  const nf = useUI(s => s.settings.numberFormat), estimate = useRecoveryEstimate(owner, layer)
  const stateOwner = owner.state
  const previous = useRef<{ owner: typeof stateOwner; layer: ResetLayer; preview: NonNullable<typeof estimate.preview> } | undefined>(undefined)
  useEffect(() => {
    if (estimate.preview) previous.current = { owner: stateOwner, layer, preview: estimate.preview }
  }, [stateOwner, layer, estimate.preview])
  const p = estimate.preview ?? (previous.current?.owner === stateOwner && previous.current.layer === layer ? previous.current.preview : undefined)
  if (!p) return <div className="rf-forecast dim" role="status">{t('analysis.updating')}{estimate.error && <button className="btn sm" onClick={estimate.retry}>{t('analysis.retry')}</button>}</div>
  const investment = previewInvestment(game, p)
  // Resource growth has its own contribution; a production-only ratio would
  // misleadingly label a crown/dust/aether investment as ×1.
  const upgrade = p.target ? R.upgrades.get(p.target) : undefined
  const level = p.target ? game.state.upgrades[p.target] ?? 0 : 0
  const next = upgrade?.mods(level + 1).find(m => m.op === 'mul')
  const current = upgrade?.mods(level).find(m => m.stat === next?.stat && m.op === 'mul')
  const multiplier = p.multiplier.eq(1) && next ? modValue(next).div(current ? modValue(current) : 1) : p.multiplier
  const effect = p.multiplier.eq(1) && next ? ` · ${t(R.stats.get(next.stat)?.nameKey ?? next.stat)}` : ''
  const recovery = estimate.error ? t('prestige.recovery.error') : estimate.pending ? t('prestige.recovery.calculating')
    : estimate.seconds !== undefined && Number.isFinite(estimate.seconds) ? t('prestige.recovery', { t: fmtDuration(estimate.seconds * 1000) })
      : estimate.missing.length ? t('prestige.recovery.supply', { resources: estimate.missing.map(id => t(R.resources.get(id)?.nameKey ?? id)).join(listSeparator()) })
        : shell.display?.rates.mana?.lte(0) ? t('prestige.recovery.noMana') : t('prestige.recovery.pending')
  return <div className="rf-forecast dim">
    {p.rebuilding ? <div>{t('prestige.rebuild', { cost: fmt(p.targetCost, nf) })}</div> : investment.targetVisible && <div>{t('prestige.target', { name: p.targets.map(id => t(R.upgrades.get(id)?.nameKey ?? id)).join(' + '), cost: fmt(p.targetCost, nf), m: fmtMul(multiplier) })}{effect}</div>}
    {investment.star && investment.starCost && <div className={investment.starFunded ? 'gold' : undefined}>{t('prestige.nextStar', { name: t(investment.star.nameKey), cost: fmt(investment.starCost, nf) })}</div>}
    <div>{investment.affordable.length || !investment.star ? t('prestige.affordable', { n: investment.affordable.length }) : t('prestige.chartHint')} · {t('prestige.kept', { n: p.keptStars, r: p.researchKept })}</div>
    <div role={estimate.pending ? 'status' : undefined}>{recovery}<Help>{t('prestige.recovery.help')}</Help></div>
    {layer === 'unity' && !game.familiarEnabled('fam.crown') && <div>{t(game.state.life.unities === 0 ? 'prestige.recovery.firstUnity' : 'prestige.recovery.crown')}</div>}
    {estimate.error && <button className="btn sm" onClick={estimate.retry}>{t('analysis.retry')}</button>}
  </div>
}
