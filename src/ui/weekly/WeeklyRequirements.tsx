import type { DesignPackage } from '../../core/save/designPackage'
import { SigilVector } from '../sigil/render'
import { R } from '../../core/registry'
import type { judgeWeeklyWork, WeeklyConstraint, WeeklyTrial } from '../../core/economy/weekly'
import { listSeparator, t, useLocale } from '../../i18n'
import { openWiki } from '../codex/wikiReference'
import { openWeeklyWorkshop } from './workshop'

export const goalName = (trial: WeeklyTrial, i: number) => trial.objective.kind === 'amplifier'
  ? t('weekly.inputCase', { input: trial.objective.cases[i].input })
  : elementName(trial.objective.goals[i].resource)

function elementName(id: string) {
  return t(R.resources.must(id).nameKey)
}

function constraintText(check: WeeklyConstraint) {
  if (check.kind === 'center') return t('weekly.center', { radius: check.radius })
  if (check.kind === 'cores' || check.kind === 'rotation' || check.kind === 'leads')
    return t('weekly.' + check.kind, { count: check.count })
  if (check.kind === 'span') return t('weekly.span', { width: check.width })
  return t('weekly.check.' + check.kind)
}

export function WeeklyRequirements({ trial, busy, edit, failed }: {
  trial: WeeklyTrial; busy: boolean; edit: () => void; failed: () => void
}) {
  useLocale()
  const wiki = async () => {
    if (!await openWeeklyWorkshop(trial)) { failed(); return }
    openWiki({ id: 'weekly', section: 'scoring' })
  }

  return <>
    <WeeklyConditions trial={trial} />
    <div className="weekly-actions">
      <button className="btn primary" disabled={busy} onClick={edit}>{t('weekly.openWorkshop')}</button>
      <button className="btn" disabled={busy} onClick={() => void wiki()}>{t('weekly.wiki')}</button>
    </div>
  </>
}

export function WeeklyConditions({ trial }: { trial: WeeklyTrial }) {
  useLocale()
  const { objective } = trial
  const requirements = objective.kind === 'amplifier' ? objective.cases.map(c => t('weekly.gainGoal', { ...c }))
    : objective.goals.map(g => t('weekly.outputGoal', { resource: elementName(g.resource), min: g.min }))
  return <>
    <ul className="weekly-goals">
      {requirements.map(line => <li key={line}>{line}</li>)}
      {objective.kind === 'ratio' && <li>{t('weekly.ratio', {
        first: goalName(trial, 0), second: goalName(trial, 1), low: objective.minRatio, high: objective.maxRatio,
      })}</li>}
      {trial.constraints.map(check => <li key={check.kind}>{constraintText(check)}</li>)}
    </ul>
    <p className="weekly-limits">{t('weekly.fixedLimits', { shapes: trial.maxShapes, designs: trial.maxDesigns })}</p>
    {(!!trial.disabledRules.length || !!trial.disabledTools.length) && <dl>
      {!!trial.disabledRules.length && <>
        <dt>{t('weekly.disabledRules')}</dt><dd>{trial.disabledRules.map(id => t(R.rules.must(id).nameKey)).join(listSeparator())}</dd>
      </>}
      {!!trial.disabledTools.length && <>
        <dt>{t('weekly.disabledTools')}</dt><dd>{trial.disabledTools.map(id => t(id === 'symbrush'
          ? R.techniques.must('t.symbrush').nameKey : R.constructs.must(id).nameKey)).join(listSeparator())}</dd>
      </>}
    </dl>}
    <details key={trial.id}>
      <summary>{t('wiki.weekly.requirements')}</summary>
      <dl>
        <dt>{t('weekly.allowed')}</dt>
        <dd>{trial.prims.map(p => t(R.primitives.must(p).nameKey)).join(listSeparator())}</dd>
        <dt>{t('weekly.research')}</dt>
        <dd>{trial.research.map(r => t(R.research.must(r).nameKey)).join(listSeparator()) || t('weekly.none')}</dd>
        <dt>{t('weekly.rules')}</dt>
        <dd>{trial.rules.filter(id => !trial.disabledRules.includes(id)).map(id => t(R.rules.must(id).nameKey)).join(listSeparator()) || t('weekly.none')}</dd>
        <dt>{t('weekly.handTechniques')}</dt><dd>{t('weekly.allTechniques')}</dd>
        <dt>{t('weekly.upgrades')}</dt>
        <dd>{t('weekly.fixedUpgrades', { ink: trial.ink, capacity: trial.capacity })}</dd>
      </dl>
    </details>
  </>
}

export function WorkPreview({ bundle, name, size = 224 }: { bundle: DesignPackage; name?: string; size?: number }) {
  const root = bundle.designs.find(d => d.id === bundle.roots[0])!
  const lookup = (id: string) => bundle.designs.find(d => `d${d.id}` === id)?.doc
  return <div className="weekly-work">
    <SigilVector doc={root.doc} drawingLookup={lookup} size={size} />
    <span>{name ?? root.name}</span>
  </div>
}

export function WeeklyMeasurements({ trial, judged }: { trial: WeeklyTrial; judged: ReturnType<typeof judgeWeeklyWork> }) {
  const locale = useLocale()
  const format = new Intl.NumberFormat(locale, { maximumSignificantDigits: 7 })
  return <ul className="weekly-measurements">
    {judged.values.map((amount, i) => <li key={i}>
      <span>{goalName(trial, i)}</span>
      <span className="mono">{format.format(amount.toNumber())}</span>
    </li>)}
  </ul>
}
