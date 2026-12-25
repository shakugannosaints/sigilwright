import Decimal from 'break_eternity.js'
import { Game } from './game'
import { R } from '../registry'
import { ECONOMY_VERSION, newState } from './state'
import { compact, zeroFlow } from '../graph/types'
import type { ElementId } from '../sigil/types'
import { buildDesignPackage, validateDesignPackage } from '../save/designPackage'
import { clearGuides } from '../sigil/ops'
import catalog from './weeklyCatalog.json'
import issuedPreviews from './weeklyIssuedPreviews.json'

export const WEEKLY_WORK_BYTES = 64 * 1024
export const WEEKLY_SCORE_SCALE = 1000
export const WEEKLY_REPORT_THRESHOLD = 5

const DAY = 86400
const MONDAY = 4 * DAY
const WEEK = 7 * DAY
const LAUNCH = Date.parse('2026-12-25T00:00:00+08:00') / 1000
export interface WeeklyEnvironment {
  prims: readonly string[]
  research: readonly string[]
  rules: readonly string[]
  disabledRules: readonly string[]
  disabledTools: readonly string[]
  ink: number
  capacity: number
  maxShapes: number
  maxDesigns: number
}
export type WeeklyConstraint =
  | { kind: 'capacity' }
  | { kind: 'mirror' }
  | { kind: 'center'; radius: number }
  | { kind: 'cores'; count: number }
  | { kind: 'rotation'; count: number }
  | { kind: 'leads'; count: number }
  | { kind: 'span'; width: number }
  | { kind: 'subarray' }

interface SupplyGoal { resource: ElementId; min: number }
export type WeeklyObjective =
  | { kind: 'supply'; goals: readonly SupplyGoal[] }
  | { kind: 'ratio'; goals: readonly [SupplyGoal, SupplyGoal]; minRatio: number; maxRatio: number }
  | { kind: 'amplifier'; cases: readonly { input: number; minGain: number }[] }

export interface WeeklyBrief extends WeeklyEnvironment {
  key: string
  objective: WeeklyObjective
  constraints: readonly WeeklyConstraint[]
}
export interface WeeklyTopic extends WeeklyBrief {
  reference: string
}
export interface WeeklyTrial extends WeeklyTopic {
  id: string
  start: number
  end: number
  /** Archived boards scored by a previous geometry ruleset. */
  legacy?: boolean
}

// The catalog contains final combinations measured with the same judge used to submit and verify entries.
export const weeklyTopics = catalog as readonly WeeklyTopic[]
const issued = issuedPreviews as Readonly<Partial<Record<number, WeeklyTopic>>>

export function weeklyTrial(steamSeconds: number): WeeklyTrial {
  const preview = steamSeconds < LAUNCH
  const epoch = preview ? MONDAY : LAUNCH
  const week = Math.floor((steamSeconds - epoch) / WEEK)
  const start = epoch + week * WEEK
  const previous = preview ? issued[week] : undefined
  const round = preview ? Math.floor((start - LAUNCH) / WEEK) : week
  const index = ((round % weeklyTopics.length) + weeklyTopics.length) % weeklyTopics.length
  const topic = previous ?? weeklyTopics[index]
  const version = previous ? 'v2' : preview ? 'v4' : 'v6'
  return {
    ...topic,
    id: `sigilwright.weekly.${version}.e${ECONOMY_VERSION}.${week}.${topic.key}`,
    ...(preview ? { legacy: true } : {}),
    start,
    end: preview ? Math.min(start + WEEK, LAUNCH) : start + WEEK,
  }
}

/** The first official round was already open when the overlap rules changed. */
export function originalWeeklyBoard(trial: WeeklyTrial) {
  if (trial.start === LAUNCH && !trial.legacy) return trial.id.replace('.weekly.v6.', '.weekly.v5.')
}

/** Walk the real boundaries, including the shortened final preview week. */
export function completedWeeklyTrials(steamSeconds: number): WeeklyTrial[] {
  const first = MONDAY + Math.min(...Object.keys(issued).map(Number)) * WEEK
  const past: WeeklyTrial[] = []
  for (let end = weeklyTrial(steamSeconds).start; end > first;) {
    const trial = weeklyTrial(end - 1)
    past.push(trial)
    const original = originalWeeklyBoard(trial)
    if (original) past.push({ ...trial, id: original, legacy: true })
    end = trial.start
  }
  return past
}

export function weeklyState(brief: WeeklyEnvironment) {
  const state = newState(0)
  state.research.push(...brief.research)
  state.ward = Math.max(1, ...brief.research.map(id => R.research.must(id).tier ?? 1))
  state.techniques.push(...R.techniques.all().map(t => t.id))
  const researchRules = new Set(brief.research.flatMap(id => R.research.must(id).unlocks.rules ?? []))
  for (const rule of R.rules.all()) {
    if (brief.disabledRules.includes(rule.id)) state.rules[rule.id] = 'unknown'
    else if (researchRules.has(rule.id) || rule.research && brief.research.includes(rule.research) ||
        brief.rules.includes(rule.id)) state.rules[rule.id] = 'mastered'
  }
  state.upgrades['u.ink'] = brief.ink
  state.upgrades['u.capacity'] = brief.capacity
  return state
}

export class WeeklyGame extends Game {
  constructor(readonly trial: WeeklyTrial) {
    super(weeklyState(trial))
  }

  override isUnlocked(kind: 'prim' | 'construct' | 'node' | 'tool', id: string): boolean {
    return this.consoleUnlocked(kind, id) &&
      !((kind === 'tool' || kind === 'construct') && this.trial.disabledTools.includes(id))
  }

  override consoleUnlocked(kind: 'prim' | 'construct' | 'node' | 'tool', id: string): boolean {
    if (kind === 'prim' && !this.trial.prims.includes(id)) return false
    return super.isUnlocked(kind, id)
  }

  // Discovering a geometry while drawing must not change the weekly evaluation context.
  override notice(): void {}
}

export function weeklyWork(game: Game, designId: string): string {
  const design = game.state.designs[designId]
  const bundle = buildDesignPackage(game.state, [designId], design.name, 'design')
  if (!bundle.designs.some(d => d.doc.shapes.some(s => s.guide))) return JSON.stringify(bundle)
  // Older leaderboard clients count every submitted shape. Recollect dependencies
  // after removing guides in case a guide was the only reference to a sub-sigil.
  const designs = Object.fromEntries(bundle.designs.map(d => [
    'd' + d.id, { name: d.name, doc: clearGuides(d.doc) },
  ]))
  return JSON.stringify(buildDesignPackage({ designs }, ['d' + bundle.roots[0]], design.name, 'design'))
}

export function weeklyFixture(doc: import('../sigil/types').SigilDoc, dependencies: readonly import('../sigil/types').SigilDoc[] = []): string {
  const designs = Object.fromEntries([...dependencies, doc].map((drawing, i) => ['d' + (i + 1), { doc: drawing, name: '' }]))
  return JSON.stringify(buildDesignPackage({ designs }, ['d' + (dependencies.length + 1)], '', 'design'))
}

export function validateWeeklyWork(brief: WeeklyBrief, work: string) {
  if (new TextEncoder().encode(work).length > WEEKLY_WORK_BYTES) throw new Error('weekly.workSize')
  const bundle = validateDesignPackage(JSON.parse(work))
  if (bundle.kind !== 'design' || bundle.designs.length > brief.maxDesigns) throw new Error('weekly.shapeLimit')
  let shapes = 0
  for (const { doc } of bundle.designs) {
    shapes += doc.shapes.filter(s => s.guide !== true).length
    if (doc.areaPaint || doc.paint || doc.ins || doc.purpose === 'processing' ||
        doc.shapes.some(s => !brief.prims.includes(s.prim) || s.ink || s.paint))
      throw new Error('weekly.disallowed')
  }
  if (shapes > brief.maxShapes) throw new Error('weekly.shapeLimit')
  return { bundle, shapes }
}

export function measureWeeklyWork(brief: WeeklyBrief, work: string) {
  const { bundle, shapes } = validateWeeklyWork(brief, work)
  const judge = new Game(weeklyState(brief))
  const { roots: [root] } = judge.importDesignBundle(bundle)
  if (!judge.documentAvailable(judge.state.designs[root].doc)) throw new Error('weekly.disallowed')
  const analysis = judge.analysisFor(root)
  const objective = brief.objective
  if (!analysis || analysis.kind !== (objective.kind === 'amplifier' ? 'amplifier' : 'generator')) throw new Error('weekly.wrongKind')

  const violations: string[] = []
  const coreX = analysis.cores.map(c => c.core.center.x)
  for (const constraint of brief.constraints) {
    if (constraint.kind === 'capacity' && analysis.load > analysis.capacity) violations.push('weekly.check.capacity')
    if (constraint.kind === 'mirror' && !analysis.symmetry.mirror) violations.push('weekly.check.mirror')
    if (constraint.kind === 'center' && analysis.cores.some(c => Math.hypot(c.core.center.x, c.core.center.y) < constraint.radius))
      violations.push('weekly.check.center')
    if (constraint.kind === 'cores' && analysis.cores.length < constraint.count) violations.push('weekly.check.cores')
    if (constraint.kind === 'rotation' && analysis.symmetry.n < constraint.count) violations.push('weekly.check.rotation')
    if (constraint.kind === 'leads' && analysis.leads < constraint.count) violations.push('weekly.check.leads')
    if (constraint.kind === 'subarray' && !analysis.cores.some(c => c.core.kind === 'sub')) violations.push('weekly.check.subarray')
    if (constraint.kind === 'span' && Math.max(...coreX) - Math.min(...coreX) < constraint.width) violations.push('weekly.check.span')
  }

  if (objective.kind === 'amplifier') {
    // Let the normal sigil node apply its shared throughput and gain to each fixed input.
    const node = { id: 'test', type: 'sigil', x: 0, y: 0, design: root }
    const env = judge.nodeEnv(node)
    const amounts = objective.cases.map(({ input }) => {
      const flow = zeroFlow()
      flow.fire = compact(new Decimal(input).div(env.unit))
      const { out } = R.nodes.must('sigil').solve(node, { in: flow }, env)
      return new Decimal(out.out.fire).mul(env.unit).sub(input)
    })
    return { bundle, shapes, analysis, values: amounts, violations }
  }

  if (!judge.addNode('sigil', 0, 0, root)) throw new Error('weekly.invalid')
  const values = objective.goals.map(({ resource }) => judge.rate(resource))
  return { bundle, shapes, analysis, values, violations }
}

export function judgeWeeklyWork(brief: WeeklyBrief, work: string) {
  const measured = measureWeeklyWork(brief, work)
  const { objective } = brief
  const minima = objective.kind === 'amplifier' ? objective.cases.map(c => c.minGain) : objective.goals.map(g => g.min)
  const factors = measured.values.map((value, i) => value.div(minima[i]))
  const violations = [...measured.violations]
  if (factors.some(f => f.lt(1))) violations.push('weekly.targetsMissed')
  if (objective.kind === 'ratio' &&
      (measured.values[0].lt(measured.values[1].mul(objective.minRatio)) ||
        measured.values[0].gt(measured.values[1].mul(objective.maxRatio)))) violations.push('weekly.check.ratio')
  const weakest = factors.reduce((a, b) => a.min(b))
  const score = Math.round(weakest.mul(WEEKLY_SCORE_SCALE).toNumber())
  if (!violations.length && (!Number.isSafeInteger(score) || score < WEEKLY_SCORE_SCALE || score > 2147483647))
    throw new Error('weekly.scoreRange')
  return { ...measured, violations, score: violations.length ? null : score }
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
