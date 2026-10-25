import { R } from '../core/registry'
import type { CurioReward, CurioGrantResult } from '../core/sigil/defs'
import { fmt, fmtMul, fmtPct } from '../core/math/format'
import { modValue } from '../core/stats/stats'
import { statNameParts } from '../core/economy/statName'
import { clauseSeparator, t } from '../i18n'

/** Concrete wording of a curio reward, e.g. "墨质精炼发现时提升 1 级；每次重置后从 2 级开始". */
export function curioRewardText(r: CurioReward): string {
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
  if (r.cut) parts.push(t(`named.curio.r.cut.${r.cut.layer}`, { pct: fmtPct(r.cut.frac) }))
  if (r.startMana) parts.push(t('named.curio.r.start', { v: r.startMana }))
  return parts.map((part, i) => i < parts.length - 1 ? part.replace(/[。.]+$/, '') : part).join(clauseSeparator())
}

/** Atlas summaries keep amounts visible; glossary terms explain settlement. */
export function curioRewardSummary(r: CurioReward): string {
  const parts: string[] = []
  if (r.floor) {
    const up = R.upgrades.get(r.floor.up)
    const params = { up: up ? t(up.nameKey) : r.floor.up, now: r.floor.now ?? 0, lv: r.floor.lv }
    if (r.floor.now) parts.push(t('named.curio.short.levels', params))
    parts.push(t('named.curio.short.floor', params))
  }
  if (r.burst) parts.push(t('named.curio.short.burst', { res: t(R.resources.must(r.burst.res).nameKey), min: r.burst.min }))
  if (r.cut) parts.push(t('named.curio.short.cut', { layer: t(R.prestige.must(r.cut.layer).nameKey), pct: fmtPct(r.cut.frac) }))
  if (r.startMana) parts.push(t('named.curio.r.start', { v: r.startMana }))
  return parts.join(clauseSeparator())
}

/** Actual discovery outcome; the atlas keeps the conditional reward description. */
export function curioGrantText(r: CurioGrantResult): string {
  const parts: string[] = []
  const resource = (id: string) => { const d = R.resources.get(id); return d ? t(d.nameKey) : id }
  let skipped = false
  if (r.floor) {
    const f = r.floor, u = R.upgrades.get(f.up), up = u ? t(u.nameKey) : f.up
    if (f.levels > 0) parts.push(t('named.curio.receipt.levels', { up, n: f.levels }))
    if (f.skipped) { parts.push(t(`named.curio.receipt.upgrade.${f.skipped}`, { up })); skipped = true }
    parts.push(t('named.curio.receipt.floor', { up, lv: f.lv }))
  }
  if (r.burst) {
    const b = r.burst, res = resource(b.res)
    if (b.skipped) { parts.push(t(`named.curio.receipt.burst.${b.skipped}`, { res })); skipped = true }
    else parts.push(t('named.curio.receipt.resource', { res, n: fmt(b.amount) }))
  }
  if (r.cut) {
    const c = r.cut, p = R.prestige.get(c.layer), layer = p ? t(p.nameKey) : c.layer
    if (c.skipped) { parts.push(t(`named.curio.receipt.cut.${c.skipped}`, { layer })); skipped = true }
    else parts.push(t('named.curio.receipt.resource', { res: resource(p!.currency), n: fmt(c.amount) }))
  }
  if (r.startMana) parts.push(t('named.curio.receipt.start', { v: r.startMana }))
  if (skipped) parts.push(t('named.curio.receipt.noReplay'))
  return parts.join(clauseSeparator())
}

/** Reward line of a named figure: the curio's concrete reward or the major figure's bonus text. */
export function namedBonusText(id: string): string {
  const d = R.named.get(id)
  if (!d) return ''
  if (d.minor) return curioRewardSummary(d.minor.reward)
  if (!d.bonus.length) return t(d.bonusKey)
  return d.bonus.map(m => {
    const stat = statNameParts(m.stat), name = t(stat.key, stat.rule ? { rule: t(stat.rule) } : {})
    const value = modValue(m)
    const amount = m.op === 'mul' ? fmtMul(value)
      : `${m.op === 'add' ? value.lt(0) ? '' : '+' : m.op === 'pow' ? '^' : '='}${fmt(value)}`
    return `${name} ${amount}`
  }).join(clauseSeparator())
}
