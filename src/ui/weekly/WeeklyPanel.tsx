import { designOptions } from '../DesignFolders'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { judgeWeeklyWork, WeeklyGame, weeklyScoreKey, weeklyTrial, weeklyWork, WEEKLY_SCORE_SCALE, type WeeklyTrial } from '../../core/economy/weekly'
import type { DesignPackage } from '../../core/save/designPackage'
import { t, useLocale } from '../../i18n'
import { Icon } from '../kit/Icon'
import { WeeklyArchive } from './WeeklyArchive'
import { ExampleReveal } from '../codex/ExampleReveal'
import { WeeklyMeasurements, WeeklyRequirements, WorkPreview, goalName } from './WeeklyRequirements'
import { openWeeklyWorkshop, weeklyDraft } from './workshop'
import {
  readWeeklyReports, readWeeklyRows, readWeeklyWork, updateWeeklyReports, visibleWeeklyRows, workDetails,
  type SteamWeekly, type SteamWeeklyRow,
} from './steamWeekly'
import './weekly.css'

function WeeklyReference({ trial, copy }: { trial: WeeklyTrial; copy: (bundle: DesignPackage) => void }) {
  useLocale()
  const judged = useMemo(() => judgeWeeklyWork(trial, trial.reference), [trial])
  const minima = trial.objective.kind === 'amplifier'
    ? trial.objective.cases.map(c => c.minGain) : trial.objective.goals.map(g => g.min)
  const margin = judged.values.map((value, i) => value.div(minima[i]).toNumber())
  const closest = margin.indexOf(Math.min(...margin))
  return <section>
    <p>{t('weekly.referenceHint', { goal: goalName(trial, closest) })}</p>
    <WeeklyMeasurements trial={trial} judged={judged} />
    <WorkPreview bundle={judged.bundle} name={t('weekly.reference')} />
    <button className="btn sm" onClick={() => copy(judged.bundle)}>{t('weekly.copyReference')}</button>
  </section>
}

export function WeeklyPanel({ steam }: { steam: SteamWeekly }) {
  useLocale()
  const [archive, setArchive] = useState(false)
  return <>
    <nav className="weekly-tabs">
      <button className={archive ? 'tab' : 'tab on'} aria-pressed={!archive} onClick={() => setArchive(false)}>{t('weekly.current')}</button>
      <button className={archive ? 'tab on' : 'tab'} aria-pressed={archive} onClick={() => setArchive(true)}>{t('weekly.archive')}</button>
    </nav>
    {archive ? <WeeklyArchive steam={steam} /> : <CurrentTrial steam={steam} />}
  </>
}

function CurrentTrial({ steam }: { steam: SteamWeekly }) {
  const locale = useLocale()
  const [owner, setOwner] = useState<WeeklyGame>()
  const trial = owner?.trial
  const [rows, setRows] = useState<SteamWeeklyRow[]>([])
  const [votes, setVotes] = useState(new Map<string, number>())
  const [choice, setChoice] = useState<{ trialId: string; id: string }>()
  const design = choice && choice.trialId === trial?.id ? choice.id : owner?.state.studioDraft?.designId ?? ''
  const [selected, setSelected] = useState<{ row: SteamWeeklyRow; bundle?: DesignPackage }>()
  const previewRow = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    if (selected?.bundle) previewRow.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(true)
  const request = useRef(0)
  const inspected = useRef(new Map<string, DesignPackage | null>())
  const run = useCallback(async (action: (current: () => boolean) => Promise<void>) => {
    const seq = ++request.current
    const current = () => seq === request.current
    setBusy(true)
    setNotice('')
    try { await action(current) }
    catch (error) {
      if (current()) setNotice(error instanceof Error && error.message.startsWith('weekly.') ? error.message : 'weekly.unavailable')
    } finally {
      if (current()) setBusy(false)
    }
  }, [])

  const load = useCallback(async (current: () => boolean) => {
    const info = await steam.info()
    const next = weeklyTrial(info.time)
    const reports = next.id + '.reports'
    const [nextRows, nextVotes] = await Promise.all([
      readWeeklyRows(steam, next, info.steamId),
      readWeeklyReports(steam, reports),
    ])
    if (!current()) return
    setSelected(undefined)
    setOwner(weeklyDraft(next))
    setRows(nextRows)
    setVotes(nextVotes)
    const invalid: SteamWeeklyRow[] = []
    for (const row of visibleWeeklyRows(nextRows.filter(row => row.rank <= 50), nextVotes).slice(0, 10)) {
      if (!current()) return
      const key = next.id + ':' + weeklyScoreKey(row)
      if (!inspected.current.has(key)) {
        try {
          const checked = await readWeeklyWork(steam, next, row)
          if (checked !== undefined) inspected.current.set(key, checked)
        } catch { continue }
      }
      if (row.steamId !== info.steamId && inspected.current.get(key) === null) invalid.push(row)
    }
    if (invalid.length && current()) {
      await updateWeeklyReports(steam, reports, invalid)
      const refreshed = await readWeeklyReports(steam, reports)
      if (current()) setVotes(refreshed)
    }
  }, [steam])

  useEffect(() => {
    void run(load)
    return () => { request.current++ }
  }, [load, run])

  const candidate = useMemo<({ work: string } & ReturnType<typeof judgeWeeklyWork>) | { error: string } | undefined>(() => {
    if (!trial || !owner || !design || !owner.state.designs[design]) return
    try {
      const work = weeklyWork(owner, design)
      return { work, ...judgeWeeklyWork(trial, work) }
    } catch (error) {
      return { error: error instanceof Error && error.message.startsWith('weekly.') ? error.message : 'weekly.invalid' }
    }
  }, [owner, trial, design])

  const submit = () => {
    if (!trial || !candidate || 'error' in candidate || candidate.score === null) return
    const score = candidate.score
    void run(async current => {
      if (weeklyTrial((await steam.info()).time).id !== trial.id) {
        await load(current)
        if (current()) setNotice('weekly.newRound')
        return
      }
      const accepted = await steam.submit(trial.id, score, await workDetails(candidate.work), candidate.work)
      await load(current)
      if (current()) setNotice(accepted ? 'weekly.submitted' : 'weekly.keptBest')
    })
  }

  const viewWork = (row: SteamWeeklyRow) => {
    if (!trial) return
    void run(async current => {
      const key = trial.id + ':' + weeklyScoreKey(row)
      const checked = inspected.current.has(key) ? inspected.current.get(key) : await readWeeklyWork(steam, trial, row)
      if (!current()) return
      setSelected({ row, bundle: checked ?? undefined })
      if (checked === undefined) setNotice('weekly.pendingWork')
      if (checked === null) {
        setNotice('weekly.mismatch')
        if ((await steam.info()).steamId !== row.steamId) {
          const board = trial.id + '.reports'
          await updateWeeklyReports(steam, board, [row])
          const refreshed = await readWeeklyReports(steam, board)
          if (current()) setVotes(refreshed)
        }
      }
      if (checked !== undefined) inspected.current.set(key, checked)
    })
  }

  const points = (score: number) => (score / WEEKLY_SCORE_SCALE).toLocaleString(locale, { maximumFractionDigits: 3 })
  const date = (seconds: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(seconds * 1000)
  const visible = visibleWeeklyRows(rows, votes)
  const designIds = owner?.state.designOrder ?? []
  return <section className="weekly-panel" aria-busy={busy}>
    <div className="weekly-scroll">
      <header className="weekly-header">
        {trial && <div>
          <h3>{t('weekly.objective.' + trial.objective.kind)}</h3>
          <p className="dim"><time dateTime={new Date(trial.start * 1000).toISOString()}>{date(trial.start)}</time> – <time dateTime={new Date(trial.end * 1000).toISOString()}>{date(trial.end)}</time></p>
        </div>}
        <button className="btn" disabled={busy} onClick={() => void run(load)}>{t('weekly.refresh')}</button>
      </header>
      {trial && <div className="weekly-columns">
        <div className="weekly-brief">
          <WeeklyRequirements trial={trial} busy={busy} failed={() => setNotice('weekly.cannotEnter')}
            edit={() => void run(async () => { if (!await openWeeklyWorkshop(trial)) throw new Error('weekly.cannotEnter') })} />
          <ExampleReveal key={trial.key} id={trial.id} label={t('weekly.reference')}>{() => <WeeklyReference trial={trial} copy={reference =>
            void run(async () => { if (!await openWeeklyWorkshop(trial, reference)) throw new Error('weekly.cannotEnter') })} />}</ExampleReveal>
          {!designIds.length && <p className="dim">{t('weekly.noDesign')}</p>}
          {candidate && ('error' in candidate ? <p className="warn">{t(candidate.error)}</p> : <div className="weekly-candidate">
            <WorkPreview bundle={candidate.bundle} />
            <div>
              <WeeklyMeasurements trial={trial} judged={candidate} />
              {candidate.violations.length
                ? <ul className="warn">{candidate.violations.map(key => <li key={key}>{t(key)}</li>)}</ul>
                : candidate.score !== null && <p>{t('weekly.production', { value: points(candidate.score) })}</p>}
            </div>
          </div>)}
        </div>
        <div className="weekly-standings">
          <h3>{t('weekly.leaderboard')}</h3>
          {!visible.length && !busy && <p className="dim">{t('weekly.empty')}</p>}
          {!!visible.length && <div className="weekly-list"><table>
            <thead><tr><th scope="col">{t('weekly.rank')}</th><th scope="col">{t('weekly.player')}</th><th scope="col">{t('weekly.rate')}</th><th scope="col">{t('weekly.work')}</th></tr></thead>
            <tbody>{visible.map(row => {
              const key = weeklyScoreKey(row)
              const preview = selected && weeklyScoreKey(selected.row) === key ? selected.bundle : undefined
              const player = row.name && row.name !== '[unknown]' ? row.name : row.steamId
              const action = t(preview ? 'common.close' : 'weekly.view')
              return <Fragment key={key}>
                <tr>
                  <td className="mono">{row.rank}</td>
                  <td className="weekly-player" title={player}>{player}</td>
                  <td className="mono">×{points(row.score)}</td>
                  <td><button className="btn ghost icon" title={action} aria-label={action} disabled={busy || row.attachment === '0'} aria-expanded={!!preview}
                    onClick={() => preview ? setSelected(undefined) : viewWork(row)}>
                    <Icon name={preview ? 'close' : 'eye'} size={16} />
                  </button></td>
                </tr>
                {preview && <tr ref={previewRow}><td colSpan={4}><WorkPreview bundle={preview} /></td></tr>}
              </Fragment>
            })}</tbody>
          </table></div>}
        </div>
      </div>}
    </div>
    <footer className="weekly-footer">
      <div className="weekly-status" role="status">{busy ? t('weekly.loading') : notice ? t(notice) : ''}</div>
      {trial && owner && <div className="weekly-submit">
        <label className="weekly-picker">
          {t('weekly.choose')}
          <select className="field" value={design} disabled={busy || !designIds.length} onChange={e => setChoice({ trialId: trial.id, id: e.target.value })}>
            <option value="">{t('weekly.choosePlaceholder')}</option>
            {designOptions(designIds, undefined, owner.state)}
          </select>
        </label>
        <button className="btn primary" disabled={busy || !candidate || 'error' in candidate || candidate.score === null}
          onClick={submit}>{t('weekly.submit')}</button>
      </div>}
    </footer>
  </section>
}
