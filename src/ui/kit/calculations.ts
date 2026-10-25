import { listSeparator, t } from '../../i18n'
import { BAL } from '../../content/economy/balance'
import { R } from '../../core/registry'
import { ELEMENTS } from '../../core/sigil/types'
import { fmtQuality } from '../../core/math/format'
import { OVERLAP_FREE, OVERLAP_RETAIN } from '../../core/sigil/overlap'

/** Shared wording for the same curve gate in research, workshop and unification. */
export function curveRequirementText(p: number, nf?: Parameters<typeof fmtQuality>[1]): string {
  return t('curve.requirements', { p: fmtQuality(p, nf) })
}

export function overlapHelpText(): string {
  return t('studio.overlap.help', { free: OVERLAP_FREE, from: OVERLAP_FREE + 1, retain: OVERLAP_RETAIN })
}

/** Read balance constants at display time so descriptions follow economy tuning. */
export function calculationText(id: string): string | undefined {
  switch (id) {
    case 'stardust': case 'reforge':
      return t('ui.text.f76ccda1ac', { p0: BAL.v5.prestige.dustDiv, p1: BAL.v5.prestige.firstDustThreshold, p2: BAL.v5.prestige.dustThreshold })
    case 'crown': case 'ascend':
      return t('ui.text.3f569e338c', { p0: BAL.v5.prestige.crownDiv, p1: 0.5 })
    case 'seal': case 'unity':
      return t('ui.text.27669f6c5f', { p0: BAL.v5.prestige.sealDiv, p1: 0.75 })
    case 'generator': case 'resonance': case 'resonanceBase': case 'productionBase': case 'k':
      return t('ui.text.fda33bfe43')
    case 'furnace': case 'fusion':
      return t('calculation.furnace')
    case 'amplifier': case 'capacity': case 'throughput':
      return t('ui.text.d80b2c2fa1', { p0: BAL.v9.amplifier.fullDepth, p1: BAL.v9.amplifier.efficiency * 100 })
    case 'condenser': case 'mana':
      return t('ui.text.b44ff60515', { p0: ELEMENTS.map(e => `${t(R.resources.get(e)?.nameKey ?? `res.${e}`)} ×${R.resources.get(e)?.condense ?? 1}`).join(listSeparator()) })
    case 'altar': case 'insight':
      return t('ui.text.7337747250', { p0: BAL.altar.ratio, p1: BAL.altar.perKind })
    case 'sub': case 'embedEfficiency':
      return t('ui.text.898f890e93', { p0: BAL.ch3.subReference, p1: BAL.ch3.subReference, p2: BAL.ch3.subReference })
    case 'efficiency': case 'budget':
      return t('ui.text.b78df32b7d')
    case 'trial':
      return t('ui.text.a2631b3f25')
    case 'routing':
      return t('ui.text.9d7c8f51f7')
    case 'inscription': case 'inscap':
      return t('ui.text.3b8c30fa97')
    case 'pricing': case 'research':
      return t('ui.text.5f65e7981c')
    default: return undefined
  }
}

export const CALCULATION_TERMS = ['stardust', 'crown', 'seal', 'generator', 'amplifier', 'condenser', 'altar', 'sub', 'efficiency', 'trial', 'routing', 'inscription', 'pricing'] as const
