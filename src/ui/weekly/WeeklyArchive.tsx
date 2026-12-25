import { useEffect, useRef, useState } from 'react'
import { completedWeeklyTrials, weeklyScoreKey, WEEKLY_SCORE_SCALE, type WeeklyTrial } from '../../core/economy/weekly'
import { exportDesignPackage, type DesignPackage } from '../../core/save/designPackage'
import { t, useLocale } from '../../i18n'
import { copyText } from '../kit/FileShareButton'
import { Icon } from '../kit/Icon'
import { WeeklyConditions, WorkPreview } from './WeeklyRequirements'
import { readArchivedRows, readWeeklyWork, type SteamWeekly, type SteamWeeklyRow } from './steamWeekly'

function Retry({ message, retry }: { message: string; retry: () => void }) {
  return <div className="archive-message" role="alert">{t(message)}
    <button className="btn sm" onClick={retry}>{t('save.retry')}</button>
  </div>
}

export function WeeklyArchive({ steam }: { steam: SteamWeekly }) {
  const locale = useLocale()
  const [weeks, setWeeks] = useState<WeeklyTrial[]>()
  const [failed, setFailed] = useState(false)
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (failed) return
    let active = true
    void steam.info().then(info => {
      if (active) setWeeks(completedWeeklyTrials(info.time))
    }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [steam, failed])

  const trial = weeks?.[index]
  const date = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Shanghai' })
  return <section className="weekly-panel weekly-archive">
    <div className="weekly-scroll">
      {failed ? <Retry message="weekly.unavailable" retry={() => setFailed(false)} />
        : !weeks ? <p role="status">{t('weekly.loading')}</p>
        : !trial ? <p>{t('weekly.noHistory')}</p> : <>
          <div className="archive-switch">
            <button className="btn icon" aria-label={t('weekly.older')} title={t('weekly.older')}
              disabled={index === weeks.length - 1} onClick={() => setIndex(index + 1)}><Icon name="chevronLeft" /></button>
            <select className="field" aria-label={t('weekly.archive')} value={index} onChange={e => setIndex(Number(e.target.value))}>
              {weeks.map((week, i) => <option key={week.id} value={i}>
                {date.format(week.start * 1000)} · {t('weekly.objective.' + week.objective.kind)}
                {week.legacy && ' · ' + t('weekly.legacy')}
              </option>)}
            </select>
            <button className="btn icon" aria-label={t('weekly.newer')} title={t('weekly.newer')}
              disabled={index === 0} onClick={() => setIndex(index - 1)}><Icon name="chevronRight" /></button>
          </div>
          <details className="archive-rules weekly-brief">
            <summary>{t('weekly.archiveRules')}</summary>
            <WeeklyConditions trial={trial} />
          </details>
          <ArchiveBoard key={trial.id} steam={steam} trial={trial} />
        </>}
    </div>
  </section>
}

const player = (row: SteamWeeklyRow) => row.name && row.name !== '[unknown]' ? row.name : row.steamId

function ArchiveBoard({ steam, trial }: { steam: SteamWeekly; trial: WeeklyTrial }) {
  const locale = useLocale()
  const [rows, setRows] = useState<SteamWeeklyRow[]>()
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string>()
  const active = useRef<HTMLButtonElement>(null)
  const cache = useRef(new Map<string, DesignPackage>())
  useEffect(() => {
    if (failed || rows) return
    const controller = new AbortController()
    void readArchivedRows(steam, trial, controller.signal).then(result => {
      if (!controller.signal.aborted) setRows(result)
    }, () => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [steam, trial, failed, rows])

  const search = query.trim().toLowerCase()
  const matches = rows?.filter(row => player(row).toLowerCase().includes(search) || String(row.rank) === search) ?? []
  const index = Math.max(0, matches.findIndex(row => selected ? row.steamId === selected : String(row.rank) === search))
  const row = matches[index]
  useEffect(() => {
    const el = active.current
    const list = el?.parentElement
    if (!el || !list) return
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight
  }, [row, search])
  if (failed) return <Retry message="weekly.unavailable" retry={() => setFailed(false)} />
  if (!rows) return <p className="archive-message" role="status">{t('weekly.loading')}</p>
  if (!rows.length) return <p className="archive-message">{t('weekly.archiveEmpty')}</p>

  const points = (entry: SteamWeeklyRow) => '×' + (entry.score / WEEKLY_SCORE_SCALE).toLocaleString(locale, { maximumFractionDigits: 3 })
  return <div className="archive-grid">
    <div className="archive-ranking">
      <input className="field" type="search" value={query} aria-label={t('weekly.search')} placeholder={t('weekly.search')}
        onChange={e => { setQuery(e.target.value); setSelected(undefined) }} />
      <div className="archive-columns dim"><span>{t('weekly.rank')}</span><span>{t('weekly.player')}</span><span>{t('weekly.rate')}</span></div>
      <div className="archive-rows">
        {matches.map(entry => <button key={entry.steamId} ref={entry === row ? active : undefined}
          className="archive-columns" aria-pressed={entry === row} onClick={() => setSelected(entry.steamId)}>
          <span className="mono">{entry.rank}</span><span title={player(entry)}>{player(entry)}</span>
          <span className="mono">{points(entry)}</span>
        </button>)}
      </div>
    </div>
    {row ? <div className="archive-detail">
      <div className="archive-switch">
        <button className="btn ghost icon" aria-label={t('weekly.prevWork')} title={t('weekly.prevWork')}
          disabled={!index} onClick={() => setSelected(matches[index - 1].steamId)}><Icon name="chevronLeft" /></button>
        <strong title={player(row)}>#{row.rank} · {player(row)} · {points(row)}</strong>
        <button className="btn ghost icon" aria-label={t('weekly.nextWork')} title={t('weekly.nextWork')}
          disabled={index === matches.length - 1} onClick={() => setSelected(matches[index + 1].steamId)}><Icon name="chevronRight" /></button>
      </div>
      <ArchiveWork key={weeklyScoreKey(row)} steam={steam} trial={trial} row={row} cache={cache.current}
        reload={() => setRows(undefined)} />
    </div> : <p className="archive-message">{t('weekly.noMatch')}</p>}
  </div>
}

function ArchiveWork({ steam, trial, row, cache, reload }: {
  steam: SteamWeekly; trial: WeeklyTrial; row: SteamWeeklyRow; cache: Map<string, DesignPackage>
  reload: () => void
}) {
  const key = weeklyScoreKey(row)
  const [bundle, setBundle] = useState(() => cache.get(key))
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState('')
  useEffect(() => {
    if (bundle || error) return
    let active = true
    void readWeeklyWork(steam, trial, row).then(result => {
      if (!active) return
      if (!result) { setError(result === null ? 'weekly.mismatch' : 'weekly.pendingWork'); return }
      cache.set(key, result)
      setBundle(result)
    }, () => { if (active) setError('weekly.unavailable') })
    return () => { active = false }
  }, [steam, trial, row, key, cache, bundle, error])

  if (error) return <Retry message={error} retry={error === 'weekly.pendingWork' ? reload : () => setError('')} />
  if (!bundle) return <p role="status" className="archive-message">{t('weekly.loadingWork')}</p>
  const copy = async () => {
    const code = exportDesignPackage(bundle)
    const ok = await copyText(code)
    setCopied(ok)
    setManual(ok ? '' : code)
  }
  return <>
    <WorkPreview bundle={bundle} size={320} />
    <button className="btn primary" onClick={() => void copy()} aria-live="polite">
      <Icon name={copied ? 'check' : 'copy'} size={16} />{t(copied ? 'share.copied' : 'weekly.copyCode')}
    </button>
    {manual && <><span role="alert">{t('share.copy.failed')}</span>
      <textarea autoFocus readOnly className="field" aria-label={t('share.code')} value={manual} onFocus={e => e.target.select()} />
    </>}
  </>
}
