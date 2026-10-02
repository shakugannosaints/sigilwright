import { R } from '../core/registry'
import type { CurioReward } from '../core/sigil/defs'
import { t } from '../i18n'

/** Concrete wording of a curio reward, e.g. "墨质精炼发现时提升 1 级；每次重置后从 2 级开始". */
export function curioRewardText(r: CurioReward & { startMana?: number }): string {
  const parts: string[] = []
  if (r.floor) {
    const u = R.upgrades.get(r.floor.up)
    const up = u ? t(u.nameKey) : r.floor.up
    parts.push(r.floor.now ? t('named.curio.r.floor', { up, now: r.floor.now, lv: r.floor.lv }) : t('named.curio.r.floor0', { up, lv: r.floor.lv }))
  }
  if (r.burst) {
    const d = R.resources.get(r.burst.res)
    parts.push(t('named.curio.r.burst', { res: d ? t(d.nameKey) : r.burst.res, min: r.burst.min }))
  }
  if (r.cut) parts.push(t(`named.curio.r.cut.${r.cut.layer}`, { pct: `${Math.round(r.cut.frac * 100)}%` }))
  if (r.startMana) parts.push(t('named.curio.r.start', { v: r.startMana }))
  return parts.join('；')
}

/** Reward line of a named figure: the curio's concrete reward or the major figure's bonus text. */
export function namedBonusText(id: string): string {
  const d = R.named.get(id)
  if (!d) return ''
  return d.minor ? curioRewardText(d.minor.reward) : t(d.bonusKey)
}
