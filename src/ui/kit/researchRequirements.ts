import { R } from '../../core/registry'
import type { NumberFormat } from '../../core/math/format'
import { BAL } from '../../content/economy/balance'
import { hasKey, t } from '../../i18n'
import { curveRequirementText } from './calculations'
import { divisionLabel } from '../../content/drafting'
import type { Game } from '../../core/economy/game'

export function researchDescription(id:string):string {
  const r=R.research.must(id),label=divisionLabel(id)
  return t(r.descKey,r.branch==='drafting'&&label?{v:label}:undefined)
}

const subThreeDesignKey = 'research.flag.ability.subThree.design'

export function subThreeRequirementRows(game: Game) {
  const certified = !!game.state.flags['ability.subThree']
  return [
    { text: t('ward.req.unity'), done: certified || game.state.life.unities > 0 },
    { text: t(subThreeDesignKey), done: certified },
  ]
}

/** Application certificates have their own gate; unity's current price/gate is separate. */
export function researchFlagText(flag: string, nf: NumberFormat): string {
  if (flag === 'ability.subThree') return [
    t('research.flag.ability.subThree.prerequisites', { depthResearch: R.research.must('r.sub.depth3').nameKey }),
    t(subThreeDesignKey),
  ].join('\n')
  const key = `research.flag.${flag}`
  if (hasKey(key)) return t(key, {
    requirements: curveRequirementText(BAL.ch4.unity.designP, nf),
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
