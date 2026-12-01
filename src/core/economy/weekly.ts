import { Game } from './game'
import { R } from '../registry'
import { ECONOMY_VERSION, newState } from './state'
import type { BaseElementId } from '../sigil/types'
import { buildDesignPackage, validateDesignPackage } from '../save/designPackage'

export const WEEKLY_WORK_BYTES = 64 * 1024
export const WEEKLY_SCORE_SCALE = 1000
export const WEEKLY_REPORT_THRESHOLD = 5

const DAY = 86400
const MONDAY = 4 * DAY
const presets: readonly {
  resource: BaseElementId
  prims: readonly string[]
  research: readonly string[]
  ink: number
  capacity: number
  maxShapes: number
  maxDesigns: number
}[] = [
  { resource: 'fire', prims: ['tri', 'circle'], research: [], ink: 0, capacity: 0, maxShapes: 8, maxDesigns: 1 },
  { resource: 'earth', prims: ['tri', 'square', 'circle'], research: ['r.square'], ink: 2, capacity: 2, maxShapes: 12, maxDesigns: 1 },
  { resource: 'water', prims: ['tri', 'square', 'hex', 'circle'], research: ['r.square', 'r.hex'], ink: 4, capacity: 3, maxShapes: 12, maxDesigns: 1 },
  { resource: 'fire', prims: ['tri', 'circle', 'sub'], research: ['r.pent', 'r.sub'], ink: 3, capacity: 4, maxShapes: 20, maxDesigns: 3 },
]

export function weeklyTrial(steamSeconds: number) {
  const week = Math.floor((steamSeconds - MONDAY) / (7 * DAY))
  const start = MONDAY + week * 7 * DAY
  return {
    ...presets[week % presets.length],
    id: `sigilwright.weekly.v1.e${ECONOMY_VERSION}.${week}`,
    start,
    end: start + 7 * DAY,
  }
}
export type WeeklyTrial = ReturnType<typeof weeklyTrial>

export function weeklyWork(game: Game, designId: string): string {
  const design = game.state.designs[designId]
  return JSON.stringify(buildDesignPackage(game.state, [designId], design.name, 'design'))
}

export function judgeWeeklyWork(trial: WeeklyTrial, work: string) {
  if (new TextEncoder().encode(work).length > WEEKLY_WORK_BYTES) throw new Error('weekly.workSize')
  const bundle = validateDesignPackage(JSON.parse(work))
  if (bundle.kind !== 'design' || bundle.designs.length > trial.maxDesigns) throw new Error('weekly.shapeLimit')
  const state = newState(0)
  state.research.push(...trial.research)
  for (const rule of R.rules.all()) {
    if (trial.research.some(id => rule.research === id || R.research.must(id).unlocks.rules?.includes(rule.id)))
      state.rules[rule.id] = 'mastered'
  }
  state.upgrades['u.ink'] = trial.ink
  state.upgrades['u.capacity'] = trial.capacity
  const judge = new Game(state)
  let shapes = 0
  for (const { doc } of bundle.designs) {
    shapes += doc.shapes.length
    if (doc.areaPaint || doc.paint || doc.ins || doc.purpose ||
        doc.shapes.some(s => !trial.prims.includes(s.prim) || s.ink || s.paint))
      throw new Error('weekly.disallowed')
  }
  if (shapes > trial.maxShapes) throw new Error('weekly.shapeLimit')
  const { roots: [root] } = judge.importDesignBundle(bundle)
  if (!judge.documentAvailable(judge.state.designs[root].doc)) throw new Error('weekly.disallowed')
  if (!judge.addNode('sigil', 0, 0, root)) throw new Error('weekly.invalid')
  const rate = judge.rate(trial.resource)
  if (!rate.gt(0)) throw new Error('weekly.noOutput')
  const score = Math.round(rate.mul(WEEKLY_SCORE_SCALE).toNumber())
  if (!Number.isSafeInteger(score) || score < 1 || score > 2147483647) throw new Error('weekly.scoreRange')
  return { bundle, score }
}

export interface WeeklyScoreKey {
  steamId: string
  score: number
  attachment: string
}

export function weeklyScoreKey(row: WeeklyScoreKey) {
  return `${row.steamId}:${row.score}:${row.attachment}`
}

const REPORT_WORDS = 5
export const WEEKLY_REPORT_LIMIT = Math.floor(64 / REPORT_WORDS)

function uint64Words(value: string) {
  const n = BigInt(value)
  return [Number(BigInt.asIntN(32, n)), Number(BigInt.asIntN(32, n >> 32n))]
}
function fromWords(low: number, high: number) {
  return ((BigInt(high >>> 0) << 32n) | BigInt(low >>> 0)).toString()
}

export function reportDetails(row: WeeklyScoreKey): number[] {
  return [...uint64Words(row.steamId), row.score, ...uint64Words(row.attachment)]
}

export function reportedKeys(details: readonly number[]): Set<string> {
  const result = new Set<string>()
  for (let at = 0; at + REPORT_WORDS <= details.length; at += REPORT_WORDS) {
    const [idLo, idHi, score, itemLo, itemHi] = details.slice(at, at + REPORT_WORDS)
    result.add(weeklyScoreKey({ steamId: fromWords(idLo, idHi), score, attachment: fromWords(itemLo, itemHi) }))
  }
  return result
}

export function reportCounts(entries: readonly { steamId: string; details: readonly number[] }[]) {
  const voters = new Map<string, Set<string>>()
  for (const { steamId, details } of entries) for (const key of reportedKeys(details)) {
    const accounts = voters.get(key) ?? new Set<string>()
    accounts.add(steamId)
    voters.set(key, accounts)
  }
  return new Map([...voters].map(([key, accounts]) => [key, accounts.size]))
}