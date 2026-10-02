import { R } from '../../core/registry'
import { fmt, fmtDuration, fmtMul } from '../../core/math/format'
import type { ResetLayer } from '../../core/economy/reset'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useUI } from '../store'
import { Help } from '../kit/Tip'

/** Shared live explanation beside buttons and inside their confirmation. */
export function PrestigeForecast({ layer }: { layer: ResetLayer }) {
  const nf = useUI(s => s.settings.numberFormat), p = game.prestigePreview(layer)
  return <div className="rf-forecast dim">
    {p.target && <div>{t('prestige.target', { name: t(R.upgrades.get(p.target)?.nameKey ?? p.target), cost: fmt(p.targetCost, nf), m: fmtMul(p.multiplier) })}</div>}
    <div>{t('prestige.affordable', { n: p.affordable.length })} · {t('prestige.kept', { n: p.keptStars, r: p.researchKept })}</div>
    <div>{Number.isFinite(p.recoverySeconds) ? t('prestige.recovery', { t: fmtDuration(p.recoverySeconds * 1000) }) : t('prestige.recovery.pending')}<Help>{t('prestige.recovery.help')}</Help></div>
  </div>
}
