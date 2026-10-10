import { R } from '../../core/registry'
import { designP } from '../../core/economy/game'
import type { SigilAnalysis } from '../../core/sigil/types'
import { fmtMul } from '../../core/math/format'
import { listSeparator, t, useLocale } from '../../i18n'
import { statName } from '../kit/ruleText'
import { game } from '../runtime'
import { useGameChange } from '../store'
import { useStudio } from './studioStore'
import { Icon } from '../kit/Icon'
import { Help, Tip } from '../kit/Tip'
import { sfx } from '../audio/sfx'

type TrialResult = { a: SigilAnalysis; score: number; issues: { key: string; params?: Record<string, number> }[] }

const p2 = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2))

export function TrialBar({ id, res, pending = false }: { id: string; res?: TrialResult; pending?: boolean }) {
  useLocale()
  useGameChange()
  const def = R.trials.get(id)
  if (!def) return null
  const record = game.state.trials[id] ?? 0
  const issues = res?.issues ?? []
  const live = res ? issues.length ? designP(res.a) : res.score : undefined
  const better = !!res && !issues.length && res.score > record * (1 + 1e-9)
  const rewardNow = game.trialReward(id)
  const rewardNext = better ? game.trialReward(id, res!.score) : rewardNow
  const rules: string[] = []
  rules.push(t('trial.rule.capacity', { n: def.capacity ?? 30 }))
  if (def.prims) rules.push(t('trial.rule.prims', { list: def.prims.map(p => t(R.primitives.get(p)?.nameKey ?? p)).join(listSeparator()) }))
  if (def.maxShapes !== undefined) rules.push(t('trial.rule.shapes', { n: def.maxShapes }))
  if (def.cores !== undefined) rules.push(t('trial.rule.cores', { n: def.cores }))
  rules.push(t(def.kind === 'generator' ? 'trial.rule.generator' : 'trial.rule.amplifier'))
  const submit = () => {
    if (pending || !better) return
    const doc = useStudio.getState().doc
    if (game.submitTrial(id, doc)) sfx('star')
  }
  return (
    <div className="trial-bar panel" aria-busy={pending}>
      <div className="tr-head">
        <Icon name="trial" size={15} />
        <span className="serif tr-name">{t(def.nameKey)}</span>
        <Help title={t(def.nameKey)}>{t(def.descKey)} {t('trial.subtitle')}</Help>
        <span className="spacer" />
        <Tip content={t('trial.exit')}>
          <button className="btn ghost icon sm" onClick={() => { useStudio.getState().set({ trial: undefined }); sfx('tap') }}><Icon name="close" size={14} /></button>
        </Tip>
      </div>
      <div className="tr-rules">
        {rules.map((r, i) => {
          const bad = issues.some(x => ruleIssue(x.key) === i2k(def, i))
          return <span key={i} className={`chip ${bad ? 'warn' : ''}`}>{r}</span>
        })}
      </div>
      <div className="tr-score">
        <div className="tr-col">
          <span className="eyebrow">{t('trial.score')}</span>
          <span className={`mono tr-num ${issues.length ? 'dim' : better ? 'gold' : ''}`}>P {live === undefined ? '—' : p2(live)}</span>
        </div>
        <div className="tr-col">
          <span className="eyebrow">{t('trial.record')}</span>
          <span className="mono tr-num">{record > 0 ? `P ${p2(record)}` : '—'}</span>
        </div>
        <div className="tr-col">
          <span className="eyebrow">{statName(def.reward.stat)}</span>
          <span className="mono tr-num">{fmtMul(rewardNow)}{better && <><span className="dim"> → </span><span className="gold">{fmtMul(rewardNext)}</span></>}</span>
        </div>
        <button className="btn primary tr-go" disabled={pending || !better} title={pending ? t('studio.analyzing') : undefined} onClick={submit}>{t('trial.submit')}</button>
      </div>
      {issues.length > 0 && (
        <div className="tr-issues">{issues.map(x => <span key={x.key}>{t(x.key, x.params)}</span>)}</div>
      )}
    </div>
  )
}

// Maps an issue key to the index of the constraint chip it concerns.
function ruleIssue(key: string) { return key.replace('trial.issue.', '') }
function i2k(def: NonNullable<ReturnType<typeof R.trials.get>>, i: number) {
  const order: string[] = []
  order.push('capacity')
  if (def.prims) order.push('prims')
  if (def.maxShapes !== undefined) order.push('shapes')
  if (def.cores !== undefined) order.push('cores')
  order.push(def.kind)
  return order[i]
}
