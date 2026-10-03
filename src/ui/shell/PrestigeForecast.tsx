import { R } from '../../core/registry'
import { fmt, fmtDuration, fmtMul } from '../../core/math/format'
import type { ResetLayer } from '../../core/economy/reset'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useUI } from '../store'
import { Help } from '../kit/Tip'
import { modValue } from '../../core/stats/stats'

/** Shared live explanation beside buttons and inside their confirmation. */
export function PrestigeForecast({ layer }: { layer: ResetLayer }) {
  const nf = useUI(s => s.settings.numberFormat), p = game.prestigePreview(layer)
  // Resource growth has its own contribution; a production-only ratio would
  // misleadingly label a crown/dust/aether investment as ×1.
  const upgrade = p.target ? R.upgrades.get(p.target) : undefined
  const level = p.target ? game.state.upgrades[p.target] ?? 0 : 0
  const next = upgrade?.mods(level + 1).find(m => m.op === 'mul')
  const current = upgrade?.mods(level).find(m => m.stat === next?.stat && m.op === 'mul')
  const multiplier = p.multiplier.eq(1) && next ? modValue(next).div(current ? modValue(current) : 1) : p.multiplier
  const effect = p.multiplier.eq(1) && next ? ` · ${t(R.stats.get(next.stat)?.nameKey ?? next.stat)}` : ''
  return <div className="rf-forecast dim">
    {p.rebuilding ? <div>{t('prestige.rebuild', { cost: fmt(p.targetCost, nf) })}</div> : p.target && <div>{t('prestige.target', { name: p.targets.map(id => t(R.upgrades.get(id)?.nameKey ?? id)).join(' + '), cost: fmt(p.targetCost, nf), m: fmtMul(multiplier) })}{effect}</div>}
    <div>{t('prestige.affordable', { n: p.affordable.length })} · {t('prestige.kept', { n: p.keptStars, r: p.researchKept })}</div>
    <div>{Number.isFinite(p.recoverySeconds) ? t('prestige.recovery', { t: fmtDuration(p.recoverySeconds * 1000) }) : t('prestige.recovery.pending')}<Help>{t('prestige.recovery.help')}</Help></div>
  </div>
}
