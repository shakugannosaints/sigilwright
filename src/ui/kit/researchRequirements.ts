import { R } from '../../core/registry'
import { numberFormatNow, type NumberFormat } from '../../core/math/format'
import { BAL } from '../../content/economy/balance'
import { hasKey, t } from '../../i18n'
import { curveRequirementText } from './calculations'
import { divisionLabel } from '../../content/drafting'
import type { Game } from '../../core/economy/game'
import { subLensAmplifierReady, subLensGeneratorsReady } from '../../content/economy/sub-progression'

export function researchDescription(id:string):string {
  const r=R.research.must(id),label=divisionLabel(id)
  return t(r.descKey,r.branch==='drafting'&&label?{v:label}:undefined)
}

interface ApplicationCondition { text: string; done: boolean; research?: string }
interface ApplicationChecklist { rows: ApplicationCondition[]; note?: string }

/** Application certificates have their own gate; unity's current price/gate is separate. */
export function researchApplicationChecklist(flag: string, nf: NumberFormat, game?: Game): ApplicationChecklist {
  const flags = game?.state.flags
  const certified = !!flags?.[flag]
  const key = `research.flag.${flag}`
  const row = (text: string, done = false) => ({ text, done: certified || done })
  const researchRow = (research: string) => ({
    ...row(t('ward.req.research', { name: R.research.must(research).nameKey }), game?.hasResearch(research)),
    research,
  })
  if (flag === 'ability.subThree') return { rows: [
    researchRow('r.sub.depth3'),
    row(t('ward.req.unity'), (game?.state.life.unities ?? 0) > 0),
    row(t(key + '.design')),
  ] }
  if (flag === 'ability.subSource' || flag === 'ability.subCurve') return {
    rows: [row(t(key, { requirements: curveRequirementText(BAL.ch4.unity.designP, nf) }))],
    note: t(key + '.hint'),
  }
  if (flag === 'ability.subLens') {
    return { rows: [
      researchRow('r.ley2'),
      row(t(key + '.upgrade', { name: R.upgrades.must('rw.lens').nameKey }), (game?.state.upgrades['rw.lens'] ?? 0) > 0),
      row(t(key + '.amplifier'), game && !certified && subLensAmplifierReady(game)),
      row(t(key + '.generators'), game && !certified && subLensGeneratorsReady(game)),
    ] }
  }
  if (flag === 'album.first3') return { rows: [0, 1, 2].map(slot => row(
    t('codex.requirement.album', { slot: slot + 1, stage: 'album.stage.3' }), !!flags?.[`album.${slot}.3`],
  )) }
  if (hasKey(key)) return { rows: [row(t(key))] }
  const album = /^album\.(\d+)\.(\d+)$/.exec(flag)
  const text = album ? t('codex.requirement.album', { slot: Number(album[1]) + 1, stage: `album.stage.${album[2]}` })
    : t(flag === 'ending' ? 'codex.requirement.ending' : flag === 'ink.0' ? 'codex.requirement.ink' : 'codex.discovery.progress')
  return { rows: [row(text)] }
}

export function researchFlagText(flag: string, nf = numberFormatNow()): string {
  const { rows, note } = researchApplicationChecklist(flag, nf)
  return [...rows.map(row => row.text), ...(note ? [note] : [])].join('\n')
}
