import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import {
  judgeWeeklyWork, reportCounts, reportDetails, weeklyScoreKey, weeklyTopics, weeklyTrial, WeeklyGame,
  WEEKLY_REPORT_THRESHOLD, WEEKLY_SCORE_SCALE, weeklyWork,
} from '../src/core/economy/weekly'
import { readWeeklyReports, readWeeklyWork, updateWeeklyReports, visibleWeeklyRows, workDetails, type SteamWeekly, type SteamWeeklyRow } from '../src/ui/weekly/steamWeekly'

const monday = 345600
const trial = weeklyTrial(monday)
const work = trial.reference
const entry: SteamWeeklyRow = { steamId: '76561198012345678', attachment: '18446744073709551614', details: [], rank: 1,
  score: judgeWeeklyWork(trial, work).score!, name: 'Reference' }

describe('weekly trial', () => {
  it('keeps a whole week stable and rotates through different published combinations', () => {
    expect(weeklyTrial(monday + 604799)).toEqual(trial)
    expect(weeklyTrial(monday + 604800).id).not.toBe(trial.id)
    expect(new Set(weeklyTopics.map((_, i) => weeklyTrial(monday + i * 604800).key)).size).toBe(weeklyTopics.length)
  })

  it('keeps a modest scoring reference and a complete research tree for every published combination', () => {
    expect(weeklyTopics.length).toBeGreaterThanOrEqual(24)
    expect(new Set(weeklyTopics.map(t => t.objective.kind))).toEqual(new Set(['supply', 'ratio', 'amplifier']))
    for (const topic of weeklyTopics) {
      const judged = judgeWeeklyWork(topic, topic.reference)
      expect(judged.violations, topic.key).toEqual([])
      expect(judged.score, topic.key).toBeGreaterThanOrEqual(WEEKLY_SCORE_SCALE)
      expect(judged.score, topic.key).toBeLessThanOrEqual(1050)
      for (const r of topic.research) expect(R.research.must(r).requires.every(required => topic.research.includes(required))).toBe(true)
    }
  })

  it('shares the grading rules with the workshop and keeps its drawing permissions separate from the console', () => {
    const topic = weeklyTopics.find(t => t.disabledTools.includes('ring'))!
    const editor = new WeeklyGame({ ...trial, ...topic })
    const main = new Game()
    expect(editor.state.techniques).toEqual(R.techniques.all().map(t => t.id))
    expect(editor.isUnlocked('construct', 'ring')).toBe(false)
    expect(editor.consoleUnlocked('construct', 'ring')).toBe(true)
    expect(editor.consoleUnlocked('prim', 'spiral')).toBe(false)
    expect(main.state.techniques).toEqual([])
    const judged = judgeWeeklyWork(topic, topic.reference)
    const { roots: [id] } = editor.importDesignBundle(judged.bundle)
    expect(judgeWeeklyWork(topic, weeklyWork(editor, id)).score).toBe(judged.score)
    expect(() => judgeWeeklyWork({ ...topic, prims: [] }, topic.reference)).toThrow('weekly.disallowed')
  })

  it('distinguishes a confirmed mismatch from an attachment still being synchronized', async () => {
    const steam = { download: vi.fn().mockResolvedValue(work) } as unknown as SteamWeekly
    const details = await workDetails(work)
    await expect(readWeeklyWork(steam, trial, { ...entry, details })).resolves.toMatchObject({ kind: 'design' })
    await expect(readWeeklyWork(steam, trial, { ...entry, details, score: entry.score + 1 })).resolves.toBeNull()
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