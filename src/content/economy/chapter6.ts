import { R, defineResearch, defineWardTier } from '../../core/registry'
import Decimal from 'break_eternity.js'
import { GOAL_HANDLERS } from '../../core/economy/goals'
import type { AlbumEntry, WardRequirement } from '../../core/economy/types'
import { Game, designP } from '../../core/economy/game'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { BAL } from './balance'
import { PLANAR_PRICES } from './planar-prices'
import { FMT } from './research'
import { designIdentities } from '../../core/sigil/sub-contract'
import { mulPow } from '../../core/stats/stats'
import { mulText } from '../../core/math/format'

// Chapter VI: seven method assignments and five free works. Submission certifies a frozen
// snapshot's geometric quality and the assigned method's contribution in the root design.
const C6 = BAL.ch6
const T6 = 6

// ── Ward tier VI ────────────────────────────────────────────────
export const rewriteLevels = (g: Game) =>
  R.upgrades.all().filter(u => u.group === 'rewrite').reduce((n, u) => n + (g.state.upgrades[u.id] ?? 0), 0)

defineWardTier({
  id: 'ward.6', tier: 6, nameKey: 'ward.6', descKey: 'ward.6.desc',
  cost: {},
  requirements: (g): WardRequirement[] => {
    const running = g.leyOpen() && g.ley().named.includes(C6.ward.leyFlag) && g.leyPoints().filter(p => p.gen).length >= 3 && g.ley().mean > 1
    if (running) {
      g.state.flags['ability.ley'] = 1
      if (g.hasResearch('r.sub.depth5') && !g.state.flags['ability.subLey']) { g.state.flags['ability.subLey'] = 1; g.invalidate('stats') }
    }
    const ley = Boolean(g.state.flags['ability.ley'])
    return [
      { key: 'ward.req.leyDesargues', params: {}, progress: ley ? 1 : 0, ok: ley },
    ]
  },
})

// ── Research (ward tier VI) ─────────────────────────────────────
defineResearch({
  id: 'r.itri', branch: 'form', nameKey: 'rs.itri', descKey: 'rs.itri.desc', flavorKey: 'flavor.rs.itri', icon: 'itri',
  cost: C6.research.itri, requires: [], unlocks: { prims: ['itri'] }, tier: T6, col: 8, row: 0,
})
const deepen6 = (key: keyof typeof C6.deepen, base: number, col: number) => {
  const d = C6.deepen[key]
  const id = `r.d.${key}`
  defineResearch({
    id, branch: 'deepen', nameKey: `rs.d.${key}`, descKey: `rs.d.${key}.desc`, icon: 'deepen',
    cost: d.cost, growth: d.growth, levels: d.levels, requires: ['r.itri'], gateRule: `st.${key}`, unlocks: {},
    modsAt: L => (L > 0 ? [{ stat: `tune.st.${key}.per`, op: 'add', value: d.per * L, source: id }] : []),
    show: L => ({ cur: FMT.pct(base + d.per * L), next: FMT.pct(base + d.per * Math.min(L + 1, d.levels)) }),
    col, row: 5, tier: T6,
  })
}
deepen6('concur', C6.concur, 3)
deepen6('coaxis', C6.coaxis, 4)

// ── Album ───────────────────────────────────────────────────────
export const albumOpen = (g: Game) => g.state.ward >= T6
const goalDesign = (g: Game, id: string, slot: number, stage: number) => id || g.state.designOrder.find(did => {
  const check = albumCheck(g, did, slot, stage)
  return check?.geometryOk && check.stage >= stage
}) || ''

GOAL_HANDLERS.set('album', {
  complete: (g, goal) => goal.kind === 'album' && !!g.state.flags[`album.${goal.slot}.${goal.stage}`],
  status(g, goal) {
    if (goal.kind !== 'album') return { complete: false, ready: false, cost: {} }
    const complete = !!g.state.flags[`album.${goal.slot}.${goal.stage}`]
    const check = complete ? null : albumCheck(g, goalDesign(g, goal.id, goal.slot, goal.stage), goal.slot, goal.stage)
    return { complete, ready: !complete && !!check?.geometryOk && check.stage >= goal.stage, cost: complete ? {} : albumCommission(g, goal.slot, goal.stage) }
  },
  act: (g, goal) => goal.kind === 'album' && enshrine(g, goalDesign(g, goal.id, goal.slot, goal.stage), goal.slot, goal.stage),
})

const readyReviewCache = new WeakMap<Game, { state: Game['state']; key: string; ready: boolean }>()
Game.readyGoalChecks.push(g => {
  if (!albumOpen(g)) return false
  const slots = Array.from({ length: Math.min(7, albumSlotsOpen(g)) }, (_, slot) => ({ slot, stage: albumNextStage(g, slot) }))
    .filter(x => !g.state.flags[`album.${x.slot}.${x.stage}`])
  if (!slots.length) return false
  const key = JSON.stringify([g.designsKey(), g.geometryContextKey(), slots,
    g.state.album.map(e => [e.did, e.slot, e.stage, e.P, e.doc]),
    // Automatic review may select an already-earned final grade even when the
    // next unrecognized grade is free, so its payable threshold must invalidate too.
    slots.map(x => g.canAfford(albumCommission(g, x.slot, 3)))])
  const previous = readyReviewCache.get(g)
  if (previous?.state === g.state && previous.key === key) return previous.ready
  const ready = slots.some(x => Object.values(g.state.designs).some(d => albumCheck(g, d.id, x.slot)?.ok))
  if (key.length <= 500_000) readyReviewCache.set(g, { state: g.state, key, ready })
  else readyReviewCache.delete(g)
  return ready
})

/** Style signature: the three structure rules that lift the design's output the most. */
export function albumSignature(a: SigilAnalysis): string[] {
  const w = new Map<string, number>()
  const total = a.cores.reduce((s, c) => s + c.value, 0) || 1
  for (const c of a.cores) for (const m of c.muls) {
    const def = R.rules.get(m.rule)
    if (!def || def.phase !== 'structure' || m.mul <= 1) continue
    w.set(m.rule, (w.get(m.rule) ?? 0) + (c.value / total) * Math.log(m.mul))
  }
  return [...w].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 3).map(([id]) => id)
}

export const GRADUATION_TASKS = [
  { id: 'incircle', rules: ['st.incircle'] },
  { id: 'harmony', rules: ['st.harmony'] },
  { id: 'vesica', rules: ['st.vesica'] },
  { id: 'nest', rules: ['st.nest'] },
  { id: 'curves', rules: ['st.stream', 'st.width', 'st.petal', 'st.lock', 'st.growth'] },
  { id: 'concur', rules: ['st.concur'] },
  { id: 'yantra', rules: ['st.concur', 'st.bindu'], named: 'named.yantra' },
] as const

for (let slot = 0; slot < GRADUATION_TASKS.length; slot++) for (let stage = 1; stage <= 3; stage++) {
  const id = `r.album.${slot}.${stage}`
  defineResearch({ id, branch: 'system', nameKey: `rs.album.${slot}.${stage}`, descKey: 'rs.album.desc', icon: 'album', tier: T6,
    cost: { insight: new Decimal(C6.album.researchBase).mul(Decimal.pow(C6.album.researchGrowth, slot * 3 + stage - 1)),
      aether: new Decimal(C6.album.researchAether).mul(Decimal.pow(C6.album.researchAetherGrowth, slot * 3 + stage - 1)) },
    levels: C6.album.researchLevels, growth: C6.album.researchLevelGrowth,
    modsAt: level => [
      ...['output.mul', 'aether.mul', 'seal.mul'].flatMap(stat => mulPow(stat, C6.album.researchEffect, level * C6.album.researchEffectSteps / C6.album.researchLevels, id)),
      { stat: 'junctionCap', op: 'add', value: Math.floor(level / (C6.album.researchLevels / 2)) * C6.album.researchJunction, source: id },
      { stat: 'capacity', op: 'add', value: Math.floor(level / C6.album.researchLevels) * C6.album.researchCapacity, source: id },
    ],
    show: level => ({ cur: mulText(C6.album.researchEffect, level * C6.album.researchEffectSteps / C6.album.researchLevels),
      next: mulText(C6.album.researchEffect, (level + 1) * C6.album.researchEffectSteps / C6.album.researchLevels) }),
    requires: stage > 1 ? [`r.album.${slot}.${stage - 1}`] : slot >= 3 ? [`r.album.${slot - 1}.3`] : [],
    requiresFlag: stage > 1 ? `album.${slot}.${stage - 1}` : slot === 3 ? 'album.first3' : slot > 3 ? `album.${slot - 1}.3` : undefined,
    unlocks: {}, col: 8 + slot, row: stage,
  })
}

export const albumThreshold = (slot: number, stage = 3) => (C6.album.graduationP[slot] ?? C6.album.p0 * C6.album.pg ** slot) * (C6.album.stageRatios[stage - 1] ?? 1)
export const graduationCount = (album: AlbumEntry[]) => GRADUATION_TASKS.filter((_, slot) => album.some(e => e.slot === slot && (e.stage ?? 3) >= 3)).length
export const albumSlot = (album: AlbumEntry[], slot: number) => album.find(e => e.slot === slot)
export const albumNextStage = (g: Game, slot: number) => {
  if (slot >= GRADUATION_TASKS.length) return 3
  if (slot < g.state.legacyAlbumSlots) return 3
  const entry = albumSlot(g.state.album, slot)
  if (entry) return Math.min(3, (entry.stage ?? 3) + 1)
  // Recognition survives removal of the frozen snapshot; replacing it restores
  // the recognized grade and never farms the permanent grade reward.
  return [3, 2, 1].find(stage => g.state.flags[`album.${slot}.${stage}`]) ?? 1
}

/** Fraction of final core quality gained through these root-level multipliers. Child-only
 * rules cannot satisfy the assignment; decoration on a negligible core cannot carry it. */
export function albumMethodShare(a: SigilAnalysis, rules: readonly string[]): number {
  const total = a.cores.reduce((s, c) => s + c.value, 0)
  if (!(total > 0)) return 0
  return a.cores.reduce((s, c) => {
    const m = c.muls.filter(m => rules.includes(m.rule) && m.mul > 1).reduce((n, m) => n * m.mul, 1)
    return s + c.value * (1 - 1 / m)
  }, 0) / total
}

export interface AlbumCheck {
  ok: boolean
  geometryOk: boolean
  cost: Record<string, Decimal>
  P: number
  need: number
  sig: string[]
  named: string[]
  slot: number
  methodShare: number
  stage: number
  /** Existing snapshots of the same source or equivalent geometry. */
  clash: AlbumEntry[]
  replaces?: AlbumEntry
  reqs: { key: string; params: Record<string, string | number>; ok: boolean }[]
}

/** Permanent completed works open subsequent assignments; removal cannot relock a slot. */
export function albumSlotsOpen(g: Game): number {
  if (!albumOpen(g)) return 0
  let count = 3
  if ([0, 1, 2].every(i => g.state.flags[`album.${i}.3`])) {
    count = 4
    while (count < 7 && g.state.flags[`album.${count - 1}.3`]) count++
  }
  if (g.state.flags.ending) count = C6.album.slots
  return Math.max(count, g.state.legacyAlbumSlots)
}

export function albumCommission(g: Game, slot: number, stage = 3): Record<string, Decimal> {
  if (stage < 3 || slot >= 7 || g.state.flags[`album.${slot}.3`]) return {}
  return Object.fromEntries(Object.entries(PLANAR_PRICES.commissions[slot] ?? {}).map(([id, n]) => [id, new Decimal(n)]))
}

interface AlbumGeometry {
  P: number
  kind: SigilAnalysis['kind']
  sig: string[]
  named: string[]
  methodShares: number[]
}
// Keep small derived facts, not complete mutable analyses or payment / recognition results.
// The saved analysis key includes the root revision, reachable children and geometry context.
const albumGeometryCache = new WeakMap<Game, { state: Game['state']; bytes: number;
  entries: Map<string, { key: string; geometry: AlbumGeometry; bytes: number }> }>()
function albumGeometry(g: Game, did: string): AlbumGeometry | undefined {
  const d = g.state.designs[did], key = g.savedAnalysisKey(did)
  if (!d || key === undefined) return
  let cache = albumGeometryCache.get(g)
  if (!cache || cache.state !== g.state) {
    cache = { state: g.state, bytes: 0, entries: new Map() }; albumGeometryCache.set(g, cache)
  }
  const old = cache.entries.get(did)
  if (old?.key === key) {
    cache.entries.delete(did); cache.entries.set(did, old)
    return old.geometry
  }
  const a = g.analysisFor(did)
  if (!a) return
  const geometry: AlbumGeometry = { P: designP(a), kind: a.kind, sig: albumSignature(a), named: a.named.map(n => n.id),
    methodShares: GRADUATION_TASKS.map(task => albumMethodShare(a, task.rules)) }
  if (old) { cache.entries.delete(did); cache.bytes -= old.bytes }
  const bytes = 2 * (key.length + JSON.stringify(geometry).length)
  if (bytes <= 1_000_000) {
    cache.entries.set(did, { key, geometry, bytes }); cache.bytes += bytes
    while (cache.entries.size > 256 || cache.bytes > 1_000_000) {
      const first = cache.entries.keys().next().value!
      cache.bytes -= cache.entries.get(first)!.bytes; cache.entries.delete(first)
    }
  }
  return geometry
}

interface AlbumIdentities {
  state: Game['state']
  library: Game['state']['designs']
  version: string
  snapshots: string
  saved: Map<string, string>
  recognized: string[]
  shared: boolean
}
// One intern pool per library / frozen snapshot version. Tokens from distinct pools
// must never be compared. Discard the large content strings after building this index.
const albumIdentityCache = new WeakMap<Game, AlbumIdentities>()
function albumClashes(g: Game, did: string, others: AlbumEntry[]): AlbumEntry[] {
  if (!others.length) return []
  const version = g.designsKey(), snapshots = JSON.stringify(g.state.album.map(e => e.doc))
  let cached = albumIdentityCache.get(g)
  if (!cached || cached.state !== g.state || cached.library !== g.state.designs || cached.version !== version || cached.snapshots !== snapshots) {
    const docs = { ...g.state.designs } as Record<string, { doc: SigilDoc }>
    const designIds = Object.keys(docs)
    // Negative references or occupied aliases depend on which snapshots the
    // candidate is compared against. Keep the per-candidate resolution there.
    const shared = designIds.every(id => !/^d-\d+$/.test(id))
      && [...Object.values(docs), ...g.state.album].every(d => d.doc.shapes.every(s => s.prim !== 'sub' || s.p.did >= 0))
    const saved = new Map<string, string>(), recognized: string[] = []
    if (shared) {
      g.state.album.forEach((entry, i) => { docs[`d${-2 - i}`] = { doc: entry.doc } })
      // Old libraries can contain opaque IDs such as el-fire. Add roots to
      // the same intern pool while preserving every original reference target.
      let nextAlias = -2 - g.state.album.length
      const roots = designIds.map(id => {
        const numeric = Number(id.slice(1))
        if (Number.isSafeInteger(numeric) && numeric >= 0 && id === `d${numeric}`) return numeric
        const alias = nextAlias--
        docs[`d${alias}`] = docs[id]
        return alias
      })
      const ids = designIdentities(docs)
      designIds.forEach((id, i) => saved.set(id, ids.identity(roots[i])))
      g.state.album.forEach((_, i) => recognized.push(ids.identity(-2 - i)))
    }
    cached = { state: g.state, library: g.state.designs, version, snapshots, saved, recognized, shared }
    // Oversized libraries still receive the full exact comparison, without retaining
    // an unbounded secondary index. This limit never excludes a candidate.
    if (saved.size <= 4096 && snapshots.length + version.length <= 500_000) albumIdentityCache.set(g, cached)
    else albumIdentityCache.delete(g)
  }
  if (cached.shared) {
    const identity = cached.saved.get(did)
    return others.filter(e => e.did === did || cached.recognized[g.state.album.indexOf(e)] === identity)
  }
  const ids = designIdentities({ ...g.state.designs, 'd-1': { doc: g.state.designs[did].doc },
    ...Object.fromEntries(others.map((e, i) => [`d${-2 - i}`, { doc: e.doc }])) })
  const identity = ids.identity(-1)
  return others.filter((e, i) => e.did === did || ids.identity(-2 - i) === identity)
}

export function albumCheck(g: Game, did: string, requestedSlot?: number, requestedStage?: number): AlbumCheck | null {
  const d = g.state.designs[did]
  if (!d) return null
  const a = albumGeometry(g, did)
  if (!a) return null
  // Cached geometry may match a figure before its research. Apply the current
  // acceptance licence here, without adding progression to geometric cache keys.
  const named = a.named.filter(id => g.state.named[id] || g.namedReady(id))
  const P = a.P
  const sig = [...a.sig]
  const slot = requestedSlot ?? g.state.album.find(e => e.did === did && e.slot !== undefined)?.slot ??
    Array.from({ length: C6.album.slots }, (_, i) => i).find(i => !albumSlot(g.state.album, i)) ?? C6.album.slots
  const replaces = albumSlot(g.state.album, slot)
  const legacy = g.state.album.find(e => e.did === did && e.slot === undefined)
  const others = g.state.album.filter(e => e !== replaces && e !== legacy)
  const task = GRADUATION_TASKS[slot]
  const methodShare = task ? a.methodShares[slot] : 0
  const earned = task ? [3, 2, 1].find(stage => P >= albumThreshold(slot, stage)
    && methodShare + 1e-10 >= C6.album.stageShares[stage - 1]
    && !(stage === 3 && 'named' in task && !named.includes(task.named))) ?? 1 : 3
  const stage = requestedStage !== undefined ? Math.max(1, Math.min(3, requestedStage)) : Math.max(albumNextStage(g, slot), earned)
  const need = albumThreshold(slot, stage)
  // Compare resolved content, including equivalent child aliases; shape IDs and names are irrelevant.
  const clash = albumClashes(g, did, others)
  const reqs: AlbumCheck['reqs'] = [
    { key: 'album.req.generator', params: {}, ok: a.kind === 'generator' },
    { key: 'album.req.P', params: { n: Math.ceil(need) }, ok: P >= need },
    { key: 'album.req.distinct', params: {}, ok: clash.length === 0 },
    { key: 'album.req.slot', params: { n: albumSlotsOpen(g) }, ok: Number.isInteger(slot) && slot >= 0 && slot < albumSlotsOpen(g) },
  ]
  if (task) {
    const share = C6.album.stageShares[stage - 1]
    reqs.splice(2, 0, { key: 'album.req.method', params: { method: `album.task.${task.id}`, n: Math.round(share * 100) }, ok: methodShare + 1e-10 >= share })
  }
  if (task && 'named' in task && stage === 3) reqs.push({ key: 'album.req.named', params: { name: R.named.get(task.named)?.nameKey ?? task.named }, ok: named.includes(task.named) })
  if (replaces && stage <= (replaces.stage ?? 3)) reqs.push({ key: 'album.req.better', params: { n: Math.ceil(replaces.P) }, ok: P > replaces.P })
  const geometryOk = reqs.every(r => r.ok), cost = albumCommission(g, slot, stage)
  return { ok: geometryOk && g.canAfford(cost), geometryOk, cost, P, need, sig, named: named.filter(id => !R.named.get(id)?.minor), clash, replaces, slot, methodShare, stage, reqs }
}

export function enshrine(g: Game, did: string, slot?: number, stage?: number): boolean {
  if (!albumOpen(g)) return false
  const c = albumCheck(g, did, slot, stage)
  if (!c?.ok || !g.payCost(c.cost)) return false
  const d = g.state.designs[did]
  const entry: AlbumEntry = {
    id: c.replaces?.id ?? `w${Date.now().toString(36)}${g.state.album.length}`, did, name: d.name,
    doc: JSON.parse(JSON.stringify(d.doc)) as SigilDoc, P: c.P, sig: c.sig, named: c.named, at: g.state.life.playTime,
    slot: c.slot, methodShare: c.methodShare, stage: c.stage,
  }
  const kept = g.state.album.filter(e => !(e.slot === undefined && e.did === did))
  g.state.album = c.replaces ? kept.map(e => (e === c.replaces ? entry : e)) : [...kept, entry]
  if (c.slot < GRADUATION_TASKS.length) for (let stage = 1; stage <= c.stage; stage++) g.state.flags[`album.${c.slot}.${stage}`] = 1
  if (GRADUATION_TASKS.slice(0, 3).every((_, slot) => g.state.flags[`album.${slot}.3`])) g.state.flags['album.first3'] = 1
  g.recordAction('album', { id: entry.id, did, name: entry.name, slot: entry.slot, P: entry.P, entry, replaces: Boolean(c.replaces), cost: Object.fromEntries(Object.entries(c.cost).map(([k, n]) => [k, n.toString()])) })
  g.invalidate()
  g.bus.emit('album:enshrine', { id: entry.id })
  if (endingReached(g.state.album) && !g.state.flags['ending']) {
    g.state.flags['ending'] = 1
    g.bus.emit('ending', { at: g.state.life.playTime })
  }
  g.bus.emit('change', undefined)
  return true
}

/** All seven assignments need their own certified snapshot; the last is a Sri Yantra. */
export const endingReached = (album: AlbumEntry[]) => graduationCount(album) === GRADUATION_TASKS.length &&
  Boolean(albumSlot(album, 6)?.named.includes('named.yantra'))

export function unenshrine(g: Game, id: string): void {
  const entry = g.state.album.find(e => e.id === id)
  if (!entry) return
  g.state.album = g.state.album.filter(e => e.id !== id)
  g.recordAction('album-remove', { id, name: entry.name, slot: entry.slot })
  g.invalidate()
  g.bus.emit('change', undefined)
}

/** Album multiplier: 1 + per × Σ log10 P over enshrined works. */
export const albumMul = (album: AlbumEntry[]) => 1 + C6.album.per * album.reduce((s, e) => s + Math.log10(Math.max(10, e.P)), 0)

Game.modHooks.push(g => {
  const album = g.state.album ?? []
  if (album.length === 0) return []
  const m = albumMul(album)
  return [
    { stat: 'output.mul', op: 'mul', value: m, source: 'album' },
    { stat: 'seal.mul', op: 'mul', value: m, source: 'album' },
  ]
})

// Review rewards are permanent and cannot be farmed by removing, replacing or renaming works.
Game.modHooks.push(g => {
  const stages = Object.keys(g.state.flags).filter(id => /^album\.[0-6]\.[1-3]$/.test(id) && g.state.flags[id]).length
  return [
    { stat: 'output.mul', op: 'mul', value: C6.album.stageOutput, exp: stages, source: 'album.reviews' },
    { stat: 'seal.mul', op: 'mul', value: C6.album.stageSeal, exp: stages, source: 'album.reviews' },
    { stat: 'aether.mul', op: 'mul', value: C6.album.stageAether, exp: stages, source: 'album.reviews' },
  ]
})
