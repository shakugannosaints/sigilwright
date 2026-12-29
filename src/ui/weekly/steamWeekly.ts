import {
  isLaunchTrial, judgeWeeklyWork, reportCounts, reportDetails, reportedKeys, validateWeeklyWork, weeklyScoreKey,
  WEEKLY_REPORT_LIMIT, WEEKLY_REPORT_THRESHOLD, type WeeklyTrial, type WeeklyScoreKey,
} from '../../core/economy/weekly'

export interface SteamWeeklyRow extends WeeklyScoreKey {
  name: string
  rank: number
  details: number[]
}

export interface SteamWeekly {
  info(): Promise<{ appId: number; steamId: string; time: number; gameLanguage?: string; uiLanguage?: string }>
  list(board: string, from: number, to: number): Promise<{ total: number; rows: SteamWeeklyRow[] }>
  mine(board: string): Promise<SteamWeeklyRow | null>
  submit(board: string, score: number, details: number[], work: string): Promise<boolean>
  report(board: string, details: number[]): Promise<void>
  download(attachment: string): Promise<string>
}

export async function workDetails(work: string): Promise<number[]> {
  const digest = new DataView(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(work)))
  return Array.from({ length: 8 }, (_, i) => digest.getInt32(4 * i))
}

export async function readWeeklyWork(steam: SteamWeekly, trial: WeeklyTrial, row: SteamWeeklyRow) {
  if (row.attachment === '0') return undefined
  const work = await steam.download(row.attachment)
  const details = await workDetails(work)
  if ((row.details.length !== 8 && row.details.length !== 9) || details.join() !== row.details.slice(0, 8).join()) return undefined
  try {
    // An archived score belongs to the original rules. Still verify the
    // attachment digest, package, drawing limits and allowed primitives.
    if (trial.legacy) return validateWeeklyWork(trial, work).bundle
    const judged = judgeWeeklyWork(trial, work)
    // Untimed launch entries predate the geometry change. A higher result
    // today must not trigger an automatic report against their stored score.
    if (judged.score === null) return null
    const supported = isLaunchTrial(trial) && row.details.length === 8 && row.score > 0 && row.score < judged.score
    return judged.score === row.score || supported ? judged.bundle : null
  } catch {
    return null
  }
}

// Steam ranks by score alone. Reassign only the rank slots with known times,
// leaving legacy scores in place and using Steam order for the same second.
function submittedAt(row: SteamWeeklyRow, trial: WeeklyTrial) {
  const seconds = row.details[8]
  return row.details.length === 9 && Number.isInteger(seconds) && seconds >= trial.start && seconds < trial.end
    ? seconds : undefined
}

export async function readWeeklyRows(steam: Pick<SteamWeekly, 'list' | 'mine'>, trial: WeeklyTrial, steamId: string) {
  const limit = 50
  const { rows, total } = await steam.list(trial.id, 1, 100)
  const byPlayer = new Map(rows.map(row => [row.steamId, row]))
  // Complete a tie across a page boundary without downloading unrelated pages.
  async function extend(edge: SteamWeeklyRow, direction: 1 | -1) {
    for (let rank = edge.rank + direction; rank > 0 && rank <= total; rank += direction * 100) {
      const from = direction === 1 ? rank : Math.max(1, rank - 99)
      const to = direction === 1 ? Math.min(total, rank + 99) : rank
      const page = await steam.list(trial.id, from, to)
      for (const row of page.rows) if (row.score === edge.score) byPlayer.set(row.steamId, row)
      if (page.rows.length < to - from + 1 || page.rows.some(row => row.score !== edge.score)) break
    }
  }
  const edge = rows.at(-1)
  const own = byPlayer.get(steamId) ?? await steam.mine(trial.id)
  if (edge && (edge.score === rows[limit - 1]?.score || edge.score === own?.score)) await extend(edge, 1)
  if (own && !byPlayer.has(steamId)) {
    byPlayer.set(steamId, own)
    if (submittedAt(own, trial) !== undefined) {
      await extend(own, -1)
      await extend(own, 1)
    }
  }

  return rankRows(byPlayer, trial).filter(row => row.rank <= limit || row.steamId === steamId)
}

function rankRows(byPlayer: Map<string, SteamWeeklyRow>, trial: WeeklyTrial) {
  const groups = new Map<number, SteamWeeklyRow[]>()
  for (const row of byPlayer.values()) {
    if (submittedAt(row, trial) === undefined) continue
    const group = groups.get(row.score) ?? []
    group.push(row)
    groups.set(row.score, group)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const ranks = group.map(row => row.rank).sort((a, b) => a - b)
    group.sort((a, b) => a.details[8] - b.details[8] || a.rank - b.rank)
    group.forEach((row, i) => byPlayer.set(row.steamId, { ...row, rank: ranks[i] }))
  }
  return [...byPlayer.values()].sort((a, b) => a.rank - b.rank)
}

async function readPages(steam: SteamWeekly, board: string, signal?: AbortSignal) {
  const entries: SteamWeeklyRow[] = []
  for (let from = 1; ; from += 100) {
    const page = await steam.list(board, from, from + 99)
    signal?.throwIfAborted()
    entries.push(...page.rows)
    if (from + 99 >= page.total || !page.rows.length) break
  }
  return entries
}

export async function readWeeklyReports(steam: SteamWeekly, board: string) {
  return reportCounts(await readPages(steam, board))
}

export async function readArchivedRows(steam: SteamWeekly, trial: WeeklyTrial, signal: AbortSignal) {
  const [entries, reports] = await Promise.all([
    readPages(steam, trial.id, signal), readPages(steam, trial.id + '.reports', signal),
  ])
  return visibleWeeklyRows(rankRows(new Map(entries.map(row => [row.steamId, row])), trial), reportCounts(reports))
}

export async function updateWeeklyReports(steam: SteamWeekly, board: string, targets: readonly SteamWeeklyRow[]) {
  if (!targets.length) return
  const details = (await steam.mine(board))?.details.slice(0, WEEKLY_REPORT_LIMIT * 5) ?? []
  const existing = reportedKeys(details)
  details.length -= details.length % 5
  const before = details.length
  for (const row of targets) {
    if (details.length >= WEEKLY_REPORT_LIMIT * 5) break
    const key = weeklyScoreKey(row)
    if (existing.has(key)) continue
    details.push(...reportDetails(row))
    existing.add(key)
  }
  if (details.length > before) await steam.report(board, details)
}

export function visibleWeeklyRows(rows: SteamWeeklyRow[], votes: Map<string, number>) {
  return rows.filter(row => (votes.get(weeklyScoreKey(row)) ?? 0) < WEEKLY_REPORT_THRESHOLD)
}
