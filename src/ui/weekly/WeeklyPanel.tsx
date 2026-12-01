import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { judgeWeeklyWork, weeklyScoreKey, weeklyTrial, weeklyWork, WEEKLY_REPORT_THRESHOLD, WEEKLY_SCORE_SCALE, type WeeklyTrial } from '../../core/economy/weekly'
import type { DesignPackage } from '../../core/save/designPackage'
import { listSeparator, t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { SigilVector } from '../sigil/render'
import {
  readWeeklyReports, readWeeklyWork, updateWeeklyReports, visibleWeeklyRows, workDetails,
  type SteamWeekly, type SteamWeeklyRow,
} from './steamWeekly'
import './weekly.css'

function WorkPreview({ bundle }: { bundle: DesignPackage }) {
  const root = bundle.designs.find(d => d.id === bundle.roots[0])!
  const lookup = (id: string) => bundle.designs.find(d => `d${d.id}` === id)?.doc
  return <div className="weekly-work">
    <SigilVector doc={root.doc} drawingLookup={lookup} size={224} />
    <span>{root.name}</span>
  </div>
}

export function WeeklyPanel({ steam }: { steam: SteamWeekly }) {
  const locale = useLocale()
  const [trial, setTrial] = useState<WeeklyTrial>()
  const [rows, setRows] = useState<SteamWeeklyRow[]>([])
  const [votes, setVotes] = useState(new Map<string, number>())
  const [design, setDesign] = useState('')
  const [selected, setSelected] = useState<{ row: SteamWeeklyRow; bundle?: DesignPackage }>()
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
    const [{ rows: nextRows }, nextVotes] = await Promise.all([
      steam.list(next.id, 1, 50),
      readWeeklyReports(steam, reports),
    ])
    if (!current()) return
    const own = nextRows.some(row => row.steamId === info.steamId) ? null : await steam.mine(next.id)
    if (!current()) return
    setTrial(next)
    setRows(own ? [...nextRows, own] : nextRows)
    setVotes(nextVotes)
    const invalid: SteamWeeklyRow[] = []
    for (const row of visibleWeeklyRows(nextRows, nextVotes).slice(0, 10)) {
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

  const candidate = useMemo<{ work: string; bundle: DesignPackage; score: number } | { error: string } | undefined>(() => {
    if (!trial || !design) return
    try {
      const work = weeklyWork(game, design)
      return { work, ...judgeWeeklyWork(trial, work) }
    } catch (error) {
      return { error: error instanceof Error && error.message.startsWith('weekly.') ? error.message : 'weekly.invalid' }
    }
  }, [trial, design])

  const submit = () => {
    if (!trial || !candidate || 'error' in candidate) return
    void run(async current => {
      if (weeklyTrial((await steam.info()).time).id !== trial.id) {
        await load(current)
        if (current()) setNotice('weekly.newRound')
        return
      }
      const accepted = await steam.submit(trial.id, candidate.score, await workDetails(candidate.work), candidate.work)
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
  return <section className="weekly-panel" aria-busy={busy}>
    <header className="weekly-header">
      {trial && <div>
        <h3>{t('weekly.objective', { resource: t(R.resources.must(trial.resource).nameKey) })}</h3>
        <p className="dim"><time dateTime={new Date(trial.start * 1000).toISOString()}>{date(trial.start)}</time> – <time dateTime={new Date(trial.end * 1000).toISOString()}>{date(trial.end)}</time></p>
      </div>}
      <button className="btn" disabled={busy} onClick={() => void run(load)}>{t('weekly.refresh')}</button>
    </header>
    <div className="weekly-status" role="status">{busy ? t('weekly.loading') : notice ? t(notice) : ''}</div>
    {trial && <div className="weekly-columns">
      <div className="weekly-brief">
        <dl>
          <dt>{t('weekly.allowed')}</dt>
          <dd>{trial.prims.map(p => t(R.primitives.must(p).nameKey)).join(listSeparator())}</dd>
          <dt>{t('weekly.research')}</dt>
          <dd>{trial.research.map(r => t(R.research.must(r).nameKey)).join(listSeparator()) || t('weekly.none')}</dd>
          <dt>{t('weekly.upgrades')}</dt>
          <dd>{t('weekly.fixedUpgrades', { ink: trial.ink, capacity: trial.capacity })}</dd>
          <dt>{t('weekly.limits')}</dt>
          <dd>{t('weekly.fixedLimits', { shapes: trial.maxShapes, designs: trial.maxDesigns })}</dd>
        </dl>
        <label className="weekly-picker">
          {t('weekly.choose')}
          <select value={design} disabled={busy || !game.state.designOrder.length} onChange={e => setDesign(e.target.value)}>
            <option value="">{t('weekly.choosePlaceholder')}</option>
            {game.state.designOrder.map(id => <option key={id} value={id}>{game.state.designs[id].name}</option>)}
          </select>
        </label>
        {!game.state.designOrder.length && <p className="dim">{t('weekly.noDesign')}</p>}
        {candidate && ('error' in candidate ? <p className="warn">{t(candidate.error)}</p> : <>
          <p>{t('weekly.production', { value: points(candidate.score) })}</p>
          <WorkPreview bundle={candidate.bundle} />
        </>)}
        <button className="btn primary" disabled={busy || !candidate || 'error' in candidate} onClick={submit}>{t('weekly.submit')}</button>
      </div>
      <div className="weekly-standings">
        <h3>{t('weekly.leaderboard')}</h3>
        <p className="dim">{t('weekly.threshold', { count: WEEKLY_REPORT_THRESHOLD })}</p>
        {!visible.length && !busy && <p className="dim">{t('weekly.empty')}</p>}
        {!!visible.length && <table>
          <thead><tr><th scope="col">{t('weekly.rank')}</th><th scope="col">{t('weekly.player')}</th><th scope="col">{t('weekly.rate')}</th><th scope="col">{t('weekly.work')}</th></tr></thead>
          <tbody>{visible.map(row => <tr key={weeklyScoreKey(row)}>
            <td className="mono">{row.rank}</td><td>{row.name && row.name !== '[unknown]' ? row.name : row.steamId}</td><td className="mono">{points(row.score)}</td>
            <td><button className="btn sm" disabled={busy || row.attachment === '0'} onClick={() => viewWork(row)}>{t('weekly.view')}</button></td>
          </tr>)}</tbody>
        </table>}
        {selected?.bundle && visible.some(row => weeklyScoreKey(row) === weeklyScoreKey(selected.row)) && <WorkPreview bundle={selected.bundle} />}
      </div>
    </div>}
  </section>
}