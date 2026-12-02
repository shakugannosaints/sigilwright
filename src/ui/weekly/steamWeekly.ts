import {
  judgeWeeklyWork, reportCounts, reportDetails, reportedKeys, weeklyScoreKey,
  WEEKLY_REPORT_LIMIT, WEEKLY_REPORT_THRESHOLD, type WeeklyTrial, type WeeklyScoreKey,
} from '../../core/economy/weekly'

export interface SteamWeeklyRow extends WeeklyScoreKey {
  name: string
  rank: number
  details: number[]
}

export interface SteamWeekly {
  info(): Promise<{ appId: number; steamId: string; time: number }>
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
  if (details.join() !== row.details.join()) return undefined
  try {
    const judged = judgeWeeklyWork(trial, work)
    return judged.score !== null && judged.score === row.score ? judged.bundle : null
  } catch {
    return null
  }
}

export async function readWeeklyReports(steam: SteamWeekly, board: string) {
  const entries: SteamWeeklyRow[] = []
  for (let from = 1; ; from += 100) {
    const page = await steam.list(board, from, from + 99)
    entries.push(...page.rows)
    if (from + 99 >= page.total || !page.rows.length) break
  }
  return reportCounts(entries)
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