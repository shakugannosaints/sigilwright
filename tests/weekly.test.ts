import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import {
  judgeWeeklyWork, reportCounts, reportDetails, weeklyScoreKey, weeklyTrial, weeklyWork,
  WEEKLY_REPORT_THRESHOLD,
} from '../src/core/economy/weekly'
import { readWeeklyReports, readWeeklyWork, updateWeeklyReports, visibleWeeklyRows, workDetails, type SteamWeekly, type SteamWeeklyRow } from '../src/ui/weekly/steamWeekly'

const monday = 345600
const trial = weeklyTrial(monday)

function triangleWork() {
  const game = new Game()
  const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
  return weeklyWork(game, game.createDesign('Triangle', doc))
}
const entry: SteamWeeklyRow = { steamId: '76561198012345678', attachment: '18446744073709551614', details: [], rank: 1, score: 168, name: 'Triangle' }

describe('weekly trial', () => {
  it('freezes the period and judges a design independently of the author’s upgrades', () => {
    expect(weeklyTrial(monday + 604799)).toEqual(trial)
    expect(weeklyTrial(monday + 604800).id).not.toBe(trial.id)
    expect(judgeWeeklyWork(trial, triangleWork()).score).toBe(168)
    expect(judgeWeeklyWork({ ...trial, ink: 3 }, triangleWork()).score).toBe(420)
    expect(() => judgeWeeklyWork({ ...trial, prims: ['circle'] }, triangleWork())).toThrow('weekly.disallowed')
  })

  it('allows each published brief to earn a score with its fixed research', () => {
    for (const [week, primitive] of ['tri', 'square', 'hex', 'tri'].entries()) {
      const game = new Game()
      const doc = addShape(emptyDoc(), primitive, { cx: 0, cy: 0, R: .66, rot: 0 }).doc
      const work = weeklyWork(game, game.createDesign(primitive, doc))
      expect(judgeWeeklyWork(weeklyTrial(monday + week * 604800), work).score).toBeGreaterThan(0)
    }
  })

  it('distinguishes a confirmed mismatch from an attachment still being synchronized', async () => {
    const work = triangleWork()
    const steam = { download: vi.fn().mockResolvedValue(work) } as unknown as SteamWeekly
    const details = await workDetails(work)
    await expect(readWeeklyWork(steam, trial, { ...entry, details })).resolves.toMatchObject({ kind: 'design' })
    await expect(readWeeklyWork(steam, trial, { ...entry, details, score: 169 })).resolves.toBeNull()
    await expect(readWeeklyWork(steam, trial, { ...entry, details: [0] })).resolves.toBeUndefined()
    await expect(readWeeklyWork(steam, trial, { ...entry, details, attachment: '0' })).resolves.toBeUndefined()
  })

  it('counts distinct accounts across pages and keeps updated submissions visible', async () => {
    const report = reportDetails(entry)
    const reporters = Array.from({ length: WEEKLY_REPORT_THRESHOLD }, (_, i) => ({ ...entry, steamId: String(i + 1), details: [...report, ...report] }))
    expect(reportCounts([reporters[0], reporters[0]]).get(weeklyScoreKey(entry))).toBe(1)
    const list = vi.fn().mockResolvedValueOnce({ total: 101, rows: reporters.slice(0, 4) })
      .mockResolvedValueOnce({ total: 101, rows: reporters.slice(4) })
    const votes = await readWeeklyReports({ list } as unknown as SteamWeekly, trial.id + '.reports')
    expect(list).toHaveBeenLastCalledWith(trial.id + '.reports', 101, 200)
    expect(votes.get(weeklyScoreKey(entry))).toBe(WEEKLY_REPORT_THRESHOLD)
    const updated = { ...entry, attachment: '18446744073709551613' }
    expect(visibleWeeklyRows([entry, updated], votes)).toEqual([updated])
  })

  it('retains earlier votes and writes each new target once into the same Steam row', async () => {
    const report = vi.fn()
    const steam = { report, mine: vi.fn().mockResolvedValue({ details: reportDetails(entry) }) } as unknown as SteamWeekly
    const another = { ...entry, steamId: '18446744073709551615' }
    const board = trial.id + '.reports'
    await updateWeeklyReports(steam, board, [entry, another, another])
    expect(report).toHaveBeenCalledExactlyOnceWith(board, [...reportDetails(entry), ...reportDetails(another)])
  })
})