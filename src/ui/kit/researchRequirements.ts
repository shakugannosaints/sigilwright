import { R } from '../../core/registry'
import type { NumberFormat } from '../../core/math/format'
import { BAL } from '../../content/economy/balance'
import { hasKey, t } from '../../i18n'
import { curveRequirementText } from './calculations'
import { divisionLabel } from '../../content/drafting'

export function researchDescription(id:string):string {
  const r=R.research.must(id),label=divisionLabel(id)
  return t(r.descKey,r.branch==='drafting'&&label?{v:label}:undefined)
}

/** Application certificates have their own gate; unity's current price/gate is separate. */
export function researchFlagText(flag: string, nf: NumberFormat): string {
  const key = `research.flag.${flag}`
  if (hasKey(key)) return t(key, {
    requirements: curveRequirementText(BAL.ch4.unity.designP, nf),
    depthResearch: R.research.must('r.sub.depth3').nameKey,
    leyResearch: R.research.must('r.ley2').nameKey,
    lensUpgrade: R.upgrades.must('rw.lens').nameKey,
  })
  const album = /^album\.(\d+)\.(\d+)$/.exec(flag)
  if (album) return t('codex.requirement.album', { slot: Number(album[1]) + 1, stage: `album.stage.${album[2]}` })
  if (flag === 'album.first3') return t('codex.requirement.firstThree')
  if (flag === 'ending') return t('codex.requirement.ending')
  if (flag === 'ink.0') return t('codex.requirement.ink')
  return t('codex.discovery.progress')
}
