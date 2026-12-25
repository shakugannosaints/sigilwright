import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import {
  completedWeeklyTrials, judgeWeeklyWork, reportCounts, reportDetails, weeklyScoreKey, weeklyTopics, weeklyTrial, WeeklyGame,
  WEEKLY_REPORT_THRESHOLD, WEEKLY_SCORE_SCALE, weeklyFixture, weeklyWork,
} from '../src/core/economy/weekly'
import { orbit } from './fixtures/processingShowcase'
import { readArchivedRows, readWeeklyReports, readWeeklyRows, readWeeklyWork, updateWeeklyReports, visibleWeeklyRows, workDetails, type SteamWeekly, type SteamWeeklyRow } from '../src/ui/weekly/steamWeekly'

const launch = Date.UTC(2026, 11, 24, 16) / 1000
const nextFriday = Date.UTC(2026, 11, 31, 16) / 1000
const trial = weeklyTrial(launch)
const work = trial.reference
const entry: SteamWeeklyRow = { steamId: '76561198012345678', attachment: '18446744073709551614', details: [], rank: 1,
  score: judgeWeeklyWork(trial, work).score!, name: 'Reference' }

describe('weekly trial', () => {
  it('keeps both v4 previews and the launch week intact, including their references and restrictions', () => {
    const digest = (index: number) => createHash('sha256').update(JSON.stringify(weeklyTopics.at(index))).digest('hex')
    expect(digest(-2)).toBe('47fd5defedcd2a0b002fb1442e7f83cbf6a65650fcc119336a2342dc4f3020c1')
    expect(digest(-1)).toBe('cc7d68a6b6ecb8a45f4a68e197739948c751f60592803991ebd31a159c45116a')
    expect(digest(0)).toBe('7046b1f65de4e074e893529885dba96de10055548b1557bf14415c76e22ddaf6')
  })

  it('preserves issued boards, drafts and scores when switching to the new catalog', () => {
    const change = Date.UTC(2026, 11, 14) / 1000
    const current = weeklyTrial(change - 1)
    expect(weeklyTrial(change - 8 * 86400).key).toBe('ratio-earth-water-spare-geometry-2')
    expect(current.id).toMatch(/^sigilwright\.weekly\.v2\.e\d+\.2970\.ratio-fire-water-spare-geometry-1$/)
    expect(current.end).toBe(change)
    expect(judgeWeeklyWork(current, current.reference).score).toBe(1031)
    const next = weeklyTrial(change)
    expect(next.id).toMatch(/^sigilwright\.weekly\.v4\./)
    expect(next.key).toBe('fusion-magma-earth-open-1-3.5')
    expect(next.start).toBe(current.end)
  })

  it('keeps the preview round until midnight in Beijing and starts a fresh board at launch', () => {
    const preview = weeklyTrial(launch - 1)
    expect(preview).toEqual(weeklyTrial(Date.UTC(2026, 11, 21) / 1000))
    expect(preview.id).toMatch(/^sigilwright\.weekly\.v4\./)
    expect(preview.key).toBe('supply-earth-water-mirror-1-0.3225')
    expect(preview.end).toBe(launch)
    expect(trial.id).toBe('sigilwright.weekly.v5.e17.0.supply-earth-wind-open-1-0.75')
    expect(trial.key).toBe('supply-earth-wind-open-1-0.75')
    expect(trial.objective).toMatchObject({ goals: [{ resource: 'earth', min: 22845.4 }, { resource: 'wind', min: 17134.1 }] })
    expect(trial.start).toBe(launch)
    expect(trial.end).toBe(nextFriday)
  })

  it('archives a board only at rollover and walks through the short preview week', () => {
    expect(completedWeeklyTrials(launch)).toHaveLength(4)
    expect(completedWeeklyTrials(launch)[0]).toEqual(weeklyTrial(launch - 1))
    expect(completedWeeklyTrials(nextFriday - 1).some(t => t.id === trial.id)).toBe(false)
    const past = completedWeeklyTrials(nextFriday)
    expect(past[0]).toEqual(trial)
    expect(past.filter(t => t.start === launch)).toEqual([trial])
    expect(past[1]).toEqual(weeklyTrial(launch - 1))
    expect(past.every(t => t.end <= nextFriday)).toBe(true)
    expect(past.at(-1)?.start).toBe(Date.UTC(2026, 10, 30) / 1000)
  })

  it('keeps a whole week stable and rotates through different published combinations', () => {
    expect(weeklyTrial(nextFriday - 1)).toEqual(trial)
    expect(weeklyTrial(nextFriday)).toMatchObject({ key: weeklyTopics[1].key, start: nextFriday })
    expect(weeklyTrial(nextFriday).id).not.toBe(trial.id)
    expect(new Set(weeklyTopics.map((_, i) => weeklyTrial(launch + i * 604800).key)).size).toBe(weeklyTopics.length)
  })

  it('keeps a modest scoring reference and a complete research tree for every published combination', () => {
    expect(weeklyTopics.length).toBeGreaterThanOrEqual(100)
    expect(new Set(weeklyTopics.map(t => t.objective.kind))).toEqual(new Set(['supply', 'ratio', 'amplifier']))
    const briefs = weeklyTopics.map(({ key: _key, reference: _reference, ...brief }) => JSON.stringify(brief))
    expect(new Set(briefs).size).toBe(weeklyTopics.length)
    for (const topic of weeklyTopics) {
      const judged = judgeWeeklyWork(topic, topic.reference)
      expect(judged.violations, topic.key).toEqual([])
      expect(judged.shapes, topic.key).toBeLessThanOrEqual(Math.floor(topic.maxShapes / 2))
      expect(judged.score, topic.key).toBeGreaterThanOrEqual(WEEKLY_SCORE_SCALE)
      expect(judged.score, topic.key).toBeLessThanOrEqual(1050)
      for (const r of topic.research) expect(R.research.must(r).requires.every(required => topic.research.includes(required))).toBe(true)
    }
  })

  it('can draw and resubmit the new delivery briefs with the research granted in the workshop', () => {
    const requested = (resources: string[]) => weeklyTopics.find(({ objective }) => objective.kind === 'supply' &&
      objective.goals.length === resources.length && resources.every(id => objective.goals.some(g => g.resource === id)))
    const ternary = ['fireEarthWater', 'fireEarthWind', 'fireWaterWind', 'earthWaterWind']
    const topics = {
      fourElements: requested(['fire', 'earth', 'water', 'wind']),
      aether: weeklyTopics.find(({ objective }) => objective.kind === 'supply' && objective.goals.some(g => g.resource === 'aether')),
      twoFusions: requested(['magma', 'steam']),
      threefold: weeklyTopics.find(({ objective }) => objective.kind === 'supply' && objective.goals.some(g => ternary.includes(g.resource))),
      layeredAmplifier: weeklyTopics.find(t => t.objective.kind === 'amplifier' && t.research.includes('r.amp.align')),
    }
    for (const [kind, topic] of Object.entries(topics)) {
      if (!topic) throw new Error('Missing representative weekly brief for ' + kind)
      const editor = new WeeklyGame({ ...trial, ...topic })
      expect(topic.prims.every(id => editor.isUnlocked('prim', id)), topic.key).toBe(true)
      const judged = judgeWeeklyWork(topic, topic.reference)
      const { roots: [root] } = editor.importDesignBundle(judged.bundle)
      expect(judgeWeeklyWork(topic, weeklyWork(editor, root)).score, topic.key).toBe(judged.score)
    }
  })

  it('rewards gain at low flow and throughput at high flow in amplifier trials', () => {
    const tangent = weeklyFixture(orbit(6, .56, .28))
    const petals = weeklyFixture(orbit(6, .54, .40))
    for (const topic of weeklyTopics.filter(t => t.objective.kind === 'amplifier')) {
      const [lowTangent, highTangent] = judgeWeeklyWork(topic, tangent).values
      const [lowPetals, highPetals] = judgeWeeklyWork(topic, petals).values
      expect(lowPetals.gt(lowTangent), topic.key).toBe(true)
      expect(highTangent.gt(highPetals), topic.key).toBe(true)
    }
  })

  it('shares the grading rules with the workshop and keeps its drawing permissions separate from the console', () => {
    const topic = { ...trial, disabledTools: ['ring'] }
    const editor = new WeeklyGame(topic)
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

  it('excludes guides in both the main sigil and its sub-sigils at the weekly limit', () => {
    const topic = weeklyTopics.find(t => t.maxDesigns > 1)!
    const { score, shapes, bundle } = judgeWeeklyWork(topic, topic.reference)
    const limited = { ...topic, maxShapes: shapes }
    expect(bundle.designs.length).toBeGreaterThan(1)
    for (const { doc } of bundle.designs) {
      doc.shapes.push({ id: 'guide', seq: doc.nextSeq++, prim: 'circle', p: { cx: 0, cy: 0, r: .7 }, guide: true })
    }
    expect(judgeWeeklyWork(limited, JSON.stringify(bundle))).toMatchObject({ score, shapes })

    const editor = new Game()
    const { roots: [id] } = editor.importDesignBundle(bundle)
    const submitted = judgeWeeklyWork(limited, weeklyWork(editor, id))
    expect(submitted.score).toBe(score)
    expect(submitted.bundle.designs.flatMap(d => d.doc.shapes)).toHaveLength(shapes)
    expect(editor.state.designs[id].doc.shapes.some(s => s.guide)).toBe(true)

    bundle.designs[1].doc.shapes.at(-1)!.guide = false
    expect(() => judgeWeeklyWork(limited, JSON.stringify(bundle))).toThrow('weekly.shapeLimit')
  })

  it('leaves a sub-sigil used only as a guide out of the submitted package', () => {
    const editor = new Game()
    const { roots: [id] } = editor.importDesignBundle(judgeWeeklyWork(trial, work).bundle)
    const child = editor.createDesign('Guide', { shapes: [], nextSeq: 1 })
    const doc = editor.state.designs[id].doc
    doc.shapes.push({ id: 'guide', seq: doc.nextSeq++, prim: 'sub', guide: true,
      p: { cx: 0, cy: 0, r: .5, rot: 0, did: Number(child.slice(1)) } })
    const submitted = judgeWeeklyWork(trial, weeklyWork(editor, id))
    expect(submitted.bundle.designs).toHaveLength(1)
    expect(submitted.score).toBe(entry.score)
  })

  it('orders tied scores by first submission, keeping legacy slots and same-second order', async () => {
    const rows = [20, null, 10, 10, 1].map((time, i) => ({
      ...entry, rank: i + 1, steamId: String(i + 1), score: i === 4 ? 1000 : 1100,
      details: time === null ? Array(8).fill(0) : [...Array(8).fill(0), launch + time],
    }))
    const steam = { list: async () => ({ total: rows.length, rows }), mine: async () => null }
    const ranked = await readWeeklyRows(steam, trial, '1')
    expect(ranked.map(r => r.steamId)).toEqual(['3', '2', '4', '1', '5'])
    expect(ranked.map(r => r.rank)).toEqual([1, 2, 3, 4, 5])
  })

  it('completes ties crossing the top 50 and the separate personal rank across pages', async () => {
    const rows = Array.from({ length: 330 }, (_, i) => ({
      ...entry, rank: i + 1, steamId: String(i + 1), score: i < 120 ? 1300 : 1200,
      details: [...Array(8).fill(0), launch + 330 - i],
    }))
    const steam = {
      list: async (_board: string, from: number, to: number) => {
        expect(to - from).toBeLessThan(100)
        return { total: rows.length, rows: rows.slice(from - 1, to) }
      },
      mine: async () => rows[229],
    }
    const ranked = await readWeeklyRows(steam, trial, '230')
    expect(ranked).toHaveLength(51)
    expect(ranked[0]).toMatchObject({ steamId: '120', rank: 1 })
    expect(ranked[49]).toMatchObject({ steamId: '71', rank: 50 })
    expect(ranked[50]).toMatchObject({ steamId: '230', rank: 221 })
  })

  it('includes archived entries beyond the first page and hides reported works', async () => {
    const rows = Array.from({ length: 102 }, (_, i) => ({ ...entry, rank: i + 1, steamId: String(i + 1) }))
    const reports = Array.from({ length: WEEKLY_REPORT_THRESHOLD }, (_, i) =>
      ({ ...entry, steamId: String(i + 1), details: reportDetails(rows[100]) }))
    const steam = { list: async (board: string, from: number, to: number) => {
      const source = board.endsWith('.reports') ? reports : rows
      return { total: source.length, rows: source.slice(from - 1, to) }
    } } as unknown as SteamWeekly
    const result = await readArchivedRows(steam, trial, new AbortController().signal)
    expect(result).toHaveLength(101)
    expect(result.at(-1)?.rank).toBe(102)
    expect(result.some(r => r.rank === 101)).toBe(false)
  })

  it('distinguishes a confirmed mismatch from an attachment still being synchronized', async () => {
    const steam = { download: vi.fn().mockResolvedValue(work) } as unknown as SteamWeekly
    const details = await workDetails(work)
    await expect(readWeeklyWork(steam, trial, { ...entry, details })).resolves.toMatchObject({ kind: 'design' })
    await expect(readWeeklyWork(steam, trial, { ...entry, details: [...details, launch] })).resolves.toMatchObject({ kind: 'design' })
    await expect(readWeeklyWork(steam, trial, { ...entry, details, score: entry.score + 1 })).resolves.toBeNull()
    const lower = { ...entry, details, score: entry.score - 1 }
    await expect(readWeeklyWork(steam, trial, lower)).resolves.toMatchObject({ kind: 'design' })
    await expect(readWeeklyWork(steam, trial, { ...lower, details: [...details, launch] })).resolves.toBeNull()
    await expect(readWeeklyWork(steam, { ...trial, start: nextFriday }, lower)).resolves.toBeNull()
    await expect(readWeeklyWork(steam, trial, { ...entry, details: [0] })).resolves.toBeUndefined()
    await expect(readWeeklyWork(steam, trial, { ...entry, details, attachment: '0' })).resolves.toBeUndefined()
  })

  it('keeps earlier scores separate and checks archived attachments against their original drawing restrictions', async () => {
    const legacy = { ...trial, legacy: true }
    const steam = { download: vi.fn().mockResolvedValue(work) } as unknown as SteamWeekly
    const row = { ...entry, details: await workDetails(work), score: entry.score + 1 }
    await expect(readWeeklyWork(steam, trial, row)).resolves.toBeNull()
    await expect(readWeeklyWork(steam, legacy, row)).resolves.toMatchObject({ kind: 'design' })
    await expect(readWeeklyWork(steam, legacy, { ...row, details: [0] })).resolves.toBeUndefined()
    await expect(readWeeklyWork(steam, { ...legacy, prims: [] }, row)).resolves.toBeNull()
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
