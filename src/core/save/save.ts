import { migratePaintStars } from '../paint/stars'
import Decimal from 'break_eternity.js'
import { strFromU8, strToU8, zlibSync } from 'fflate'
import { checkSaveText, decodeSaveBytes, SAVE_TEXT_LIMIT } from './limits'
import { R } from '../registry'
import { discoverableResearch } from '../economy/research-discovery'
import { SCHEMA, ECONOMY_VERSION, initialRuleStates, newState } from '../economy/state'
import type { GameState, StudioDraft } from '../economy/types'
import type { SigilDoc } from '../sigil/types'
import { cleanShapeName } from '../sigil/ops'
import { validInkBands } from '../ink/pigment'
import { validDocumentPaint } from '../paint/profile'
import { defaultPaintEditor } from '../paint/drawing'
import { ELEMENTS } from '../sigil/types'
import { INSCRIPTION_MAX_CHARS, type InscriptionSpec } from '../sigil/inscription'
import { cleanLeyPresets } from '../ley/presets'
import { readSpeedrun } from '../economy/speedrun'
import { cleanGoal } from '../economy/goals'
import { cleanSupplyPlans } from '../economy/supply'
import type { SpeedrunState } from '../economy/speedrun'
import { normalizeMergerInputs } from '../graph/routing'
import { modValue } from '../stats/stats'
import { validateSaveData, validateShapeParameters } from './validate'
import { finitePrimitive, isRetiredInfinityResearch, retireInfinityDoc, retireInfinityState } from './retiredInfinity'
import { retirePostInfinity } from './retiredStage'
import { needsChapterMigrationBackup } from './chapterMigration'

type Json = Record<string, unknown>

const DEC_FIELDS: [keyof GameState, string][] = [['run', 'manaTotal'], ['run', 'insightTotal'], ['life', 'manaTotal'], ['life', 'stardustTotal'], ['life', 'crownTotal'], ['life', 'sealTotal'],
  ['prestige', 'dustCycle'], ['prestige', 'crownCycle'], ['prestige', 'dustClaimed'], ['prestige', 'crownClaimed'], ['prestige', 'sealClaimed']]
const runLogs = new WeakMap<SpeedrunState, { steps: SpeedrunState['steps']; count: number; log: string }>()

/** Compress immutable, append-only operation history; elapsed time remains cheap to save. */
function storedSpeedrun(run: SpeedrunState) {
  let cached = runLogs.get(run)
  if (!cached || cached.steps !== run.steps || cached.count !== run.steps.length) {
    const log = 'SWR1.' + b64encode(zlibSync(strToU8(JSON.stringify(run.steps)), { level: 1 }))
    cached = { steps: run.steps, count: run.steps.length, log }
    runLogs.set(run, cached)
  }
  return { version: run.version, economyVersion: run.economyVersion, elapsed: run.elapsed, finishedAt: run.finishedAt, stepCount: run.steps.length, log: cached.log }
}

/** Accept both plain initial logs and their compressed local-save representation. */
export function readStoredSpeedrun(raw: unknown): SpeedrunState | undefined {
  const r = raw as Record<string, unknown> | undefined
  if (r && typeof r.log === 'string') {
    const steps = JSON.parse(unpack('SWR1.', r.log))
    if (!Array.isArray(steps) || steps.length !== r.stepCount) throw new Error('bad speedrun count')
    return readSpeedrun({ version: r.version, economyVersion: r.economyVersion, elapsed: r.elapsed, finishedAt: r.finishedAt, steps })
  }
  return readSpeedrun(raw)
}

export function serialize(s: GameState): string {
  const out: Json = { ...s, res: Object.fromEntries(Object.entries(s.res).map(([k, v]) => [k, v.toString()])),
    starCosts: Object.fromEntries(Object.entries(s.starCosts ?? {}).map(([id, v]) => [id, v.toString()])) }
  // The withdrawn prototype must not survive in legacy state passed by callers.
  for(const key of ['infinity','dimensionProgress','spatialWorld','worldPlans','worldEnding','studioDrafts'])delete out[key]
  if (s.speedrun) out.speedrun = storedSpeedrun(s.speedrun)
  for (const a of new Set(DEC_FIELDS.map(f => f[0]))) out[a] = { ...(s[a] as object) }
  for (const [a, b] of DEC_FIELDS) (out[a] as Json)[b] = ((s[a] as unknown as Json)[b] as Decimal).toString()
  return JSON.stringify(out)
}

/** Copy a validated snapshot without parsing, migrating or sharing mutable collections. */
export function cloneSaveState(state:GameState):GameState {
  const plainCopy=(value:unknown):unknown=>Array.isArray(value)?value.map(plainCopy):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,plainCopy(entry)])):value
  const copy=typeof structuredClone==='function'?structuredClone(state):plainCopy(state) as GameState
  for(const key of ['res','starCosts'] as const)copy[key]=Object.fromEntries(Object.entries(state[key]??{}).map(([id,value])=>[id,new Decimal(value)]))
  for(const [group,key] of DEC_FIELDS)(copy[group] as unknown as Json)[key]=new Decimal((state[group] as unknown as Json)[key] as Decimal)
  return copy
}

/** Internal current-state wire, already validated by the sender. Unlike loading
 * a save, crossing a Worker boundary must not migrate or normalize progression. */
export function restoreSaveSnapshot(text: string): GameState {
  checkSaveText(text)
  const state = JSON.parse(text) as GameState
  if (state.schema !== SCHEMA || state.economyVersion !== ECONOMY_VERSION) throw new Error('Snapshot version mismatch')
  for (const key of ['res', 'starCosts'] as const)
    state[key] = Object.fromEntries(Object.entries(state[key] ?? {}).map(([id, value]) => [id, new Decimal(value)]))
  for (const [group, key] of DEC_FIELDS) {
    const row = state[group] as unknown as Json
    row[key] = new Decimal(row[key] as string)
  }
  state.speedrun = readStoredSpeedrun(state.speedrun)
  return state
}

/** Ordered migrations: migrations[n] upgrades schema n → n+1. */
const migrations: Record<number, (j: Json) => Json> = {
  11: j => {
    const research = [...(j.research as string[] ?? [])], levels = { ...(j.researchLv as Record<string, number> ?? {}) }
    const rules = { ...initialRuleStates(), ...(j.rules as GameState['rules'] ?? {}) }
    const ward = Number(j.ward ?? 1)
    // v7-v9 awarded the remaining deepening effect on mastery. Convert only
    // earned rewards to completed research; no charge or second bonus applies.
    // Only r.d.* existed in these versions; later coloring refinements share
    // the UI branch but were never automatically earned mastery rewards.
    for (const r of R.research.all()) if (r.id.startsWith('r.d.') && r.branch === 'deepen' && (r.tier ?? 1) >= 2 && (r.tier ?? 1) <= ward) {
      const mastered = r.gateRule ? rules[r.gateRule] === 'mastered' : r.requires.every(id => research.includes(id))
      if (!mastered) continue
      if (!research.includes(r.id)) research.push(r.id)
      levels[r.id] = Math.max(levels[r.id] ?? 0, r.levels ?? 1)
    }
    return { ...j, research, researchLv: levels,
      researchHistory: [...new Set([...(j.researchHistory as string[] ?? []), ...research])], economyVersion: 10 }
  },
  10: j => {
    const flags = { ...(j.flags as Record<string, number> ?? {}) }
    const research = j.research as string[] ?? []
    const depth = Math.max(1, flags['legacy.ampChain'] ?? 1, ...research.map(id =>
      /^r\.amp\.\d+$/.test(id) ? Number(id.slice(6)) : 1))
    // Keep the full gain of every previously purchased stage, including stages
    // learned before the present blueprint was built. Future stages use v9.
    flags['legacy.ampFullDepth'] = Math.max(flags['legacy.ampFullDepth'] ?? 1, depth)
    return { ...j, flags, economyVersion: 9 }
  },
  9: j => {
    const flags = { ...(j.flags as Record<string, number> ?? {}) }, research = [...(j.research as string[] ?? [])]
    const levels = j.researchLv as Record<string, number> ?? {}, upgrades = j.upgrades as Record<string, number> ?? {}
    const stars = [...new Set([...(j.stars as string[] ?? []), ...(j.starHistory as string[] ?? [])])]
    const grant = (id: string) => { if (!research.includes(id)) research.push(id) }
    // All installed facilities could previously form one chain. Preserve this
    // capacity, including unused learned slots, rather than only the active graph.
    const mods = [
      ...Object.entries(upgrades).flatMap(([id, lv]) => R.upgrades.get(id)?.mods(lv) ?? []),
      ...stars.flatMap(id => R.stars.get(id)?.mods ?? []),
      ...research.flatMap(id => { const r = R.research.get(id); return r?.modsAt?.(levels[id] ?? 1) ?? r?.mods ?? [] }),
    ]
    const slots = R.stats.must('slots').base + mods.filter(m => m.stat === 'slots' && m.op === 'add').reduce((n, m) => n + modValue(m).toNumber(), 0)
      + (Number(j.ward ?? 1) >= 5 && research.includes('r.ley2') ? 2 : 0)
    flags['legacy.ampChain'] = Math.max(1, flags['legacy.ampChain'] ?? 1, Math.floor(slots) - 1)
    for (let depth = 2; depth <= Math.min(16, flags['legacy.ampChain']); depth++) grant(`r.amp.${depth}`)
    for (const [index, id] of ['r.forge.expand', 'r.fusion.control', 'r.matrix.composite', 'r.crown.integration'].entries()) {
      const old = `r.course.2.${(index + 1) * 2}`
      if (Number(j.ward ?? 1) >= 3 || research.includes(old) && (levels[old] ?? 1) >= (flags['fix.courseSteps.2'] ?? 16)) grant(id)
    }
    if (Number(j.ward ?? 1) >= 3) flags['ability.fusionInvestment'] = 1
    const automation = { ...(j.automation as object ?? {}) } as Record<string, unknown>
    automation.queue = (automation.queue as { kind: string; id: string }[] ?? []).filter(g => g.kind !== 'research' || !R.research.get(g.id)?.retired)
    if (typeof automation.target === 'string' && R.research.get(automation.target)?.retired) automation.target = ''
    return { ...j, flags, research, researchHistory: [...new Set([...(j.researchHistory as string[] ?? []), ...research])],
      automation, economyVersion: 7, pin: typeof j.pin === 'string' && R.research.get(j.pin)?.retired ? undefined : j.pin }
  },
  8: j => {
    const flags = { ...(j.flags as Record<string, number> ?? {}) }, research = [...(j.research as string[] ?? [])]
    const own = (id: string) => research.includes(id)
    if (own('r.sub')) {
      // Preserve earned transport and repeated coupling, not future purchases.
      flags['legacy.subCoupling'] = 1
      flags['legacy.subReference'] = Math.max(flags['legacy.subReference'] ?? 0,
        own('r.sub.flux') ? 1e8 : own('r.sub.curve') ? 1e5 : own('r.sub.bandwidth') ? 1e3 : 100)
      flags['legacy.subPower'] = Math.max(flags['legacy.subPower'] ?? 0, own('r.sub.depth3') ? .75 : own('r.sub.bandwidth') ? .5 : 0)
      const completed = Array.from({ length: 7 }, (_, i) => Number(!!flags[`album.${i}.3`])).reduce((a, b) => a + b, 0)
      flags['legacy.ampFollow'] = Math.max(flags['legacy.ampFollow'] ?? 0,
        completed >= 6 ? .25 : completed >= 1 ? .025 : own('r.sub.flux') ? .005 : own('r.sub.follow') ? .001 : 0)
      for (const id of ['r.sub.structure', 'r.sub.resonance', 'r.sub.inscription']) if (!own(id)) research.push(id)
      for (const [id, has] of [['r.sub.follow2', own('r.sub.flux')], ['r.sub.follow3', completed >= 1], ['r.sub.follow4', completed >= 6]] as const)
        if (has && !own(id)) research.push(id)
    }
    return { ...j, flags, research, researchHistory: [...new Set([...(j.researchHistory as string[] ?? []), ...research])], economyVersion: 6 }
  },
  7: j => {
    const flags = { ...(j.flags as Record<string, number> ?? {}) }, research = [...(j.research as string[] ?? [])]
    // v5 prices cannot reconstruct spending under the previous economy.
    flags['fix.seals'] = 1
    const ward = Math.max(1, Math.min(6, Number(j.ward ?? 1)))
    const own = (id: string) => research.includes(id)
    flags['legacy.chapterOutput'] = [1, 1e3, 1e20, 1e50, 1e100, 1e160][ward - 1]
    if (Number(j.schema) === 7 && own('r.sub')) {
      flags['legacy.subFull'] = 1; flags['legacy.ampFollow'] = .25
      let depth = flags['legacy.subDepth'] ?? 1
      for (const [id, level] of [['r.sub.depth2', 2], ['r.sub.depth3', 3], ['r.sub.cycle', 4], ['r.sub.depth5', 5], ['r.sub.depth6', 6]] as const)
        if (own(id)) depth = Math.max(depth, level)
      if (flags['ability.subLey']) depth = Math.max(depth, 7)
      const completed = Array.from({ length: 7 }, (_, i) => Number(!!flags[`album.${i}.3`])).reduce((a, b) => a + b, 0)
      flags['legacy.subDepth'] = Math.max(depth, completed >= 6 ? 10 : completed >= 4 ? 9 : completed >= 2 ? 8 : 1)
    }
    if (own('r.sub.depth2') && !own('r.sub.bandwidth')) research.push('r.sub.bandwidth')
    if (own('r.sub.depth3') && !own('r.sub.curve')) research.push('r.sub.curve')
    // The old crownTotal is explicitly a unity-cycle counter. No dust-cycle
    // history existed: do not invent it from wallets or lifetime dust.
    const life = j.life as Json ?? {}
    const prestige = { dustCycle: '0', crownCycle: life.crownTotal ?? '0', dustClaimed: '0', crownClaimed: '0', sealClaimed: '0' }
    flags['legacy.prestigeLedger'] = 1
    for (const entry of j.album as GameState['album'] ?? []) if (entry.slot !== undefined && entry.slot < 7)
      for (let stage = 1; stage <= (entry.stage ?? 3); stage++) flags[`album.${entry.slot}.${stage}`] = 1
    const opened = Number(j.legacyAlbumSlots ?? 0)
    const completed = Array.from({ length: 7 }, (_, i) => Number(!!flags[`album.${i}.3`])).reduce((a, b) => a + b, 0)
    return { ...j, flags, research, prestige, economyVersion: 5,
      legacyAlbumSlots: Math.max(opened, ward >= 6 ? Math.min(7, 3 + Math.max(0, completed - 1)) : 0) }
  },
  6: j => {
    const flags = { ...(j.flags as Record<string, number> ?? {}) }
    // Old purchases cannot be reconstructed from the cheaper v4 prices.
    // Earlier schema migrations already handle their historical corrections.
    flags['fix.seals'] = 1
    const research = [...(j.research as string[] ?? [])], levels = j.researchLv as Record<string, number> ?? {}
    const upgrades = j.upgrades as Record<string, number> ?? {}
    const stars = [...(j.stars as string[] ?? []), ...(j.starHistory as string[] ?? [])]
    flags['legacy.subStarDepth'] = Number(stars.includes('s3.depth'))
    flags['legacy.subDepth'] = 1 + (upgrades['a.depth'] ?? 0) + Number((upgrades['rw.depth'] ?? 0) > 0) + flags['legacy.subStarDepth']
    const grant = (id: string) => { if (!research.includes(id)) research.push(id) }
    if (research.includes('r.sub') && flags['legacy.subDepth'] >= 2) grant('r.sub.depth2')
    if (research.includes('r.sub') && (flags['legacy.subDepth'] >= 3 || Number(j.ward ?? 1) >= 4)) grant('r.sub.depth3')
    // Retain every opened assignment. Keeping obsolete receipts also preserves
    // their paid fractions and exact modifiers without repricing any expenditure.
    let slots = Number(j.ward ?? 1) >= 6 ? 3 : 0
    for (let slot = 3; slot < 7; slot++) {
      if ((levels[`r.album.${slot}.1`] ?? 0) < (flags['fix.albumSteps'] ?? 6)) break
      slots++
    }
    const automation = { ...(j.automation as object ?? {}) } as Record<string, unknown>
    automation.queue = (automation.queue as { kind: string; id: string }[] ?? []).filter(g => g.kind !== 'research' || !R.research.get(g.id)?.retired)
    if (typeof automation.target === 'string' && R.research.get(automation.target)?.retired) automation.target = ''
    return { ...j, flags, research, automation, economyVersion: 4,
      legacyAlbumSlots: Math.max(Number(j.legacyAlbumSlots ?? 0), slots),
      pin: typeof j.pin === 'string' && R.research.get(j.pin)?.retired ? undefined : j.pin }
  },
  5: j => {
    const flags = { ...(j.flags as Record<string, number> ?? {}) }
    flags['legacy.economy2'] = 1
    if (Number(j.ward ?? 1) >= 5) flags['legacy.familiar.unity'] = 1
    for (const p of R.projects.all()) if (p.chapter < Number(j.ward ?? 1)) flags[`legacy.project.${p.id}`] = 1
    const upgrades = j.upgrades as Record<string, number> ?? {}
    for (const [id, level] of Object.entries(upgrades)) if (R.upgrades.get(id)?.rebuildGrowth)
      flags[`rebuild.${id}`] = Math.max(flags[`rebuild.${id}`] ?? 0, level)
    return { ...j, flags, economyVersion: 3, automation: { ...(j.automation as object ?? {}), queue: [] } }
  },
  // 1 → 2: research restructure. Construction tools became techniques (learned by drawing),
  // drawn rules became explore rules (active on discovery, deepened by research), and the
  // angle dial became drafting research. Removed entries refund what was paid for them.
  1: j => {
    const res = { ...((j.res as Record<string, string>) ?? {}) }
    const refund = (cur: string, x: number) => { res[cur] = new Decimal(res[cur] ?? 0).add(x).toString() }
    const research = Array.isArray(j.research) ? (j.research as string[]) : []
    const techniques = new Set<string>(Array.isArray(j.techniques) ? (j.techniques as string[]) : [])
    const rules = { ...((j.rules as Record<string, string>) ?? {}) }
    const OLD: Record<string, { insight: number; tech?: string; rule?: string }> = {
      'r.rotcopy': { insight: 150, tech: 't.rotate' },
      'r.mirrorTool': { insight: 500, tech: 't.mirror' },
      'r.concentric': { insight: 260, tech: 't.ring', rule: 'st.echo' },
      'r.orbit': { insight: 4000, tech: 't.orbit' },
      'r.symbrush': { insight: 2000, tech: 't.symbrush' },
      'r.vesica': { insight: 8000, rule: 'st.vesica' },
      'r.anchor': { insight: 12000, rule: 'ld.anchor' },
      'r.junction': { insight: 25000, rule: 'gl.junction' },
    }
    const kept: string[] = []
    for (const id of research) {
      const o = OLD[id]
      if (!o) { kept.push(id); continue }
      refund('insight', o.insight)
      if (o.tech) techniques.add(o.tech)
      if (o.rule) rules[o.rule] = 'mastered'
    }
    if (research.includes('r.ray')) rules['gl.lead'] = 'mastered'
    for (const [id, st] of Object.entries(rules)) if (st === 'aware') rules[id] = 'mastered'
    const upgrades = { ...((j.upgrades as Record<string, number>) ?? {}) }
    const OLD_UP: Record<string, [cur: string, base: number, growth: number]> = {
      'u.dial': ['mana', 300, 7.5], 'u.echo': ['fire', 400, 3.5], 'u.harmony': ['water', 300, 3.8],
      'u.anchor': ['earth', 600, 4], 'u.starglow': ['fire', 3000, 3.8], 'u.vesica': ['water', 1500, 4],
    }
    for (const [id, [cur, base, growth]] of Object.entries(OLD_UP)) {
      const L = upgrades[id] ?? 0
      for (let i = 0; i < L; i++) refund(cur, Math.floor(base * growth ** i))
      delete upgrades[id]
    }
    return { ...j, res, research: kept, techniques: [...techniques], rules, upgrades, researchLv: j.researchLv ?? {} }
  },
  // 3 → 4: the precision upgrade became the permanent «精细制图» drafting research; its levels are refunded in earth.
  3: j => {
    const res = { ...((j.res as Record<string, string>) ?? {}) }
    const upgrades = { ...((j.upgrades as Record<string, number>) ?? {}) }
    const L = upgrades['u.precision'] ?? 0
    let back = 0
    for (let i = 0; i < L; i++) back += Math.floor(60 * 8 ** i)
    if (back) res.earth = new Decimal(res.earth ?? 0).add(back).toString()
    delete upgrades['u.precision']
    return { ...j, res, upgrades }
  },
  4: j => {
    const life = j.life as Record<string, unknown> | undefined
    const total = new Decimal((life?.sealTotal ?? 0) as string)
    const marks = [0, 0, 0, 40, 80, 120, 180, 260, 380, 540, 760, 1000]
    const flags = { ...((j.flags as Record<string, number>) ?? {}) }
    const res = { ...((j.res as Record<string, string>) ?? {}) }
    // Finish the old seal repair with the OLD prices before switching economies.
    if (!flags['fix.seals'] && total.gt(0)) {
      let spent = new Decimal(0)
      const levels = (j.upgrades as Record<string, number>) ?? {}
      for (const u of R.upgrades.all()) if (u.currency === 'seal') {
        for (let l = 0; l < (levels[u.id] ?? 0); l++) {
          const price = u.id === 'rw.lines' ? new Decimal(50).mul(Decimal.pow(20, l)) : u.id === 'rw.lens' ? new Decimal(500) : new Decimal(u.baseCost).mul(Decimal.pow(u.growth, l))
          spent = spent.add(price.floor())
        }
      }
      res.seal = Decimal.max(res.seal ?? 0, total.sub(spent).floor()).toString()
    }
    flags['fix.seals'] = 1
    const stars = Array.isArray(j.stars) ? j.stars as string[] : []
    const starCosts = { ...((j.starCosts as Record<string, string>) ?? {}) }
    const legacyPrices = {
      IV: [1e6, 2e6, 4e6, 8e6, 2e7, 4e7, 8e7, 2e8, 4e8, 8e8, 2e9, 4e9],
      V: [1e7, 3e7, 1e8, 3e8, 1e9, 3e9, 1e10, 3e10, 1e11, 3e11, 1e12, 3e12],
    }
    for (const [sky, prices] of Object.entries(legacyPrices)) R.stars.all().filter(st => st.sky === sky).forEach((st, i) => {
      if (stars.includes(st.id) && starCosts[st.id] === undefined) starCosts[st.id] = String(prices[i] ?? st.cost)
    })
    for (const e of (j.album as { slot?: number }[] | undefined) ?? []) if (e.slot !== undefined && e.slot < 7) {
      for (let stage = 1; stage <= 3; stage++) flags[`album.${e.slot}.${stage}`] = 1
    }
    if ([0, 1, 2].every(slot => flags[`album.${slot}.3`])) flags['album.first3'] = 1
    const ward = Number(j.ward ?? 1)
    const research = [...new Set([...(j.research as string[] ?? []), ...R.research.all().filter(r => r.id.startsWith('r.course.') && (r.tier ?? 1) < ward).map(r => r.id)])]
    const researchHistory = [...new Set([...(j.researchHistory as string[] ?? []), ...research])]
    const speedrun = j.speedrun ? { ...(j.speedrun as object), economyVersion: 1 } : undefined
    return { ...j, res, flags, research, researchHistory, economyVersion: ECONOMY_VERSION, starHistory: stars, starCosts,
      legacyAlbumSlots: marks.filter(v => total.gte(v)).length, automationPhase: 0, ...(speedrun ? { speedrun } : {}) }
  },
}

export function deserialize(text: string): GameState {
  checkSaveText(text)
  let j = JSON.parse(text) as Json
  // Refuse unsupported progress before any migration can discard player works.
  const layout=j?.spatialWorld as {placements?:unknown[]} | undefined
  const spatialReceipt=(id:unknown)=>typeof id==='string'&&(id.startsWith('r.dimension.')
    ||/^(?:r\.coating\.(?:law|refine)|s\.paintSeal)\.(?:weave|domain|link|duality)$/.test(id))
  const spatialProgress=['research','researchHistory','researchDiscoveries','stars','starHistory'].some(key=>Array.isArray(j?.[key])&&(j[key] as unknown[]).some(spatialReceipt))
  const progress=j?.dimensionProgress as Json|undefined
  const hasProgress=progress&&(progress.introSeen===true||progress.studioArrivalSeen===true||progress.firstDeployment!=null
    ||['practices','discoveries','guideDone'].some(key=>progress[key]&&Object.keys(progress[key] as object).length>0))
  const spatialDoc=(v:unknown)=>{const d=v as {dimension?:number;spatial?:{objects?:unknown[]}}|null;return d?.dimension===3||Array.isArray(d?.spatial?.objects)&&d.spatial.objects.length>0}
  const workDocs=[...Object.values((j?.designs as Json)??{}).flatMap(v=>{const d=v as {doc?:unknown;history?:{doc?:unknown}[]}|null;return [d?.doc,...(Array.isArray(d?.history)?d.history.map(r=>r?.doc):[])]}),
    ...(Array.isArray(j?.album)?j.album.map((a:any)=>a?.doc):[]), ...(Object.values((j?.studioDrafts as Json)??{}).map((d:any)=>d?.doc)),(j?.studioDraft as any)?.doc,(j?.inkWorld as any)?.sourceDoc]
  // Opaque heritage archives are deliberately outside the active geometry contract.
  if(workDocs.some(spatialDoc)||spatialProgress||hasProgress||Object.keys((j?.researchLv as Json)??{}).some(spatialReceipt)
    ||j?.worldEnding!=null||Array.isArray(j?.worldPlans)&&j.worldPlans.length>0||Array.isArray(layout?.placements)&&layout.placements.length>0)throw new Error('save.unsupported3d')
  validateSaveData(j)
  // Even successful ordinary migrations retain their source works and exploration.
  // Unknown discovery IDs may leave the active catalog, but never the player's archive.
  const unknownDiscovery=['namedDiscoveries','leyDiscoveries'].some(key=>Object.keys((j[key] as Json)??{}).some(id=>!(key==='namedDiscoveries'?R.named.has(id):R.leyNamed.has(id))))
    ||Array.isArray(j.researchDiscoveries)&&j.researchDiscoveries.some(id=>typeof id!=='string'||!discoverableResearch(id))
    ||Object.keys((j.rules as Json)??{}).some(id=>id==='core.family'||id==='st.response'||id.startsWith('st.family.'))
  const archiveSource=Number(j.schema??1)<SCHEMA||Number(j.economyVersion??0)!==ECONOMY_VERSION||needsChapterMigrationBackup(j)||unknownDiscovery
  const originalArchive=archiveSource?pack('SWO1.',text):undefined
  const originalExploration=archiveSource?JSON.parse(JSON.stringify({
    named:j.named??{},namedDiscoveries:j.namedDiscoveries??{},leyDiscoveries:j.leyDiscoveries??{},rules:j.rules??{},
    techniques:j.techniques??[],researchDiscoveries:j.researchDiscoveries??[],
    leyCollected:Object.fromEntries(Object.entries((j.flags as Json)??{}).filter(([id])=>id.startsWith('ley.'))),
  })):undefined
  let v = Number(j.schema ?? 1)
  while (v < SCHEMA) { j = migrations[v]?.(j) ?? j; v++ }
  j = retirePostInfinity(j)
  // Keep the ordinary save intact while discarding the removed prototype.
  delete j.infinity
  retireInfinityState(j as unknown as GameState)
  const base = newState()
  const s: GameState = { ...base, ...(j as unknown as GameState) }
  // A default marker must not hide an old paid palette when the optional flags map was absent.
  if (!(j.flags as Json | undefined)?.['fix.paintStars']) {
    s.flags = { ...(s.flags ?? base.flags) }; delete s.flags['fix.paintStars']
  }
  if (!(j.flags as Json | undefined)?.['fix.paintBranches']) {
    s.flags = { ...(s.flags ?? base.flags) }; delete s.flags['fix.paintBranches']
  }
  const drafts=j.studioDrafts as Record<string,StudioDraft>|undefined
  if(!s.studioDraft&&drafts?.['2'])s.studioDraft=drafts['2']
  const legacy=s as unknown as Json
  for(const key of ['dimensionProgress','spatialWorld','worldPlans','worldEnding','studioDrafts'])delete legacy[key]
  s.schema = SCHEMA
  s.economyVersion = ECONOMY_VERSION
  s.starHistory = [...new Set([...(Array.isArray(s.starHistory) ? s.starHistory : []), ...(s.stars ?? [])])]
  s.starCosts = Object.fromEntries(Object.entries((j.starCosts as Json) ?? {}).map(([id, value]) => [id, new Decimal(value as string).max(0)]))
  for (const id of s.starHistory) if (s.starCosts[id] === undefined && R.stars.has(id)) s.starCosts[id] = new Decimal(R.stars.must(id).cost)
  s.legacyAlbumSlots = Math.max(0, Math.min(12, Math.floor(s.legacyAlbumSlots || 0)))
  s.automationPhase = Number.isFinite(s.automationPhase) ? Math.max(0, s.automationPhase % 0.5) : 0
  s.speedrun = readStoredSpeedrun(j.speedrun)
  s.res = { ...base.res }
  for (const [k, val] of Object.entries((j.res as Json) ?? {})) s.res[k] = new Decimal(val as string)
  for (const a of new Set(DEC_FIELDS.map(f => f[0]))) (s as unknown as Json)[a] = { ...(base[a] as object), ...(((j[a] as Json) ?? {}) as Json) }
  for (const [a, b] of DEC_FIELDS) {
    const obj = (s as unknown as Json)[a] as Json
    obj[b] = new Decimal((obj[b] as string | undefined) ?? 0)
  }
  // New rules added by content updates start in their default state; unknown IDs are preserved.
  s.rules = { ...initialRuleStates(), ...(s.rules ?? {}) }
  for (const r of R.rules.all()) if (r.discovery === 'start') s.rules[r.id] = 'mastered'
  // The entry receipt now also teaches the new area law; paid saves keep it.
  if(s.research.includes('r.coating.entry')&&(!s.flags['fix.paintStars']||s.flags['coating.legacyTools']))s.rules['paint.coreRegion']='mastered'
  s.blueprint = s.blueprint ?? base.blueprint
  normalizeMergerInputs(s.blueprint)
  s.designs = s.designs ?? {}
  s.designOrder = (s.designOrder ?? []).filter(id => s.designs[id])
  const legacyProcessors = new Set(s.blueprint.nodes.filter(n => n.type === 'ink-dyer' || n.type === 'ink-mixer').map(n => n.design))
  const legacySigils = new Set(s.blueprint.nodes.filter(n => n.type === 'sigil').map(n => n.design))
  const folderIds = new Set<string>()
  s.designFolders = (Array.isArray(s.designFolders) ? s.designFolders : []).filter(f => {
    if (!f || typeof f.id !== 'string' || !/^f\d+$/.test(f.id) || folderIds.has(f.id) || typeof f.name !== 'string' || !f.name.trim()) return false
    folderIds.add(f.id); return true
  }).map(f => ({ id: f.id, name: f.name.trim().slice(0, 24) }))
  for (const d of Object.values(s.designs)) {
    if (!folderIds.has(d.folderId ?? '')) delete d.folderId
    cleanShapeNames(d.doc)
    // The old classifier had no stored purpose. Preserve active processing
    // bindings while giving existing sigil instances their amplification back.
    cleanPurpose(d.doc, legacyProcessors.has(d.id) ? legacySigils.has(d.id) ? 'amplifier' : 'processing' : undefined)
    for (const revision of d.history ?? []) cleanPurpose(revision.doc, d.doc.purpose)
  }
  s.studioDraft = cleanStudioDraft(s.studioDraft, s.designs)
  s.seen = Array.isArray(s.seen) ? s.seen : []
  s.techniques = Array.isArray(s.techniques) ? s.techniques : []
  s.researchLv = s.researchLv && typeof s.researchLv === 'object' ? s.researchLv : {}
  // The prototype sold the full effect once. Preserve that paid endpoint;
  // discovered or merely mastered geometry is not a purchase receipt.
  if (!s.flags['fix.amplifierStructureLevels']) {
    for (const law of ['wheel', 'petals', 'tangent', 'align', 'outlets']) {
      const id = `r.amp.${law}`
      if (s.research.includes(id)) s.researchLv[id] = R.research.must(id).levels ?? 1
    }
    s.flags['fix.amplifierStructureLevels'] = 1
  }
  // Old RGB bands remain appearance. No palette, level, bill or completion is granted or charged again.
  s.flags['fix.coating1']=1
  // Delaying entry must not reduce the caps already enjoyed by paid saves.
  // Mark every save, including unpainted ones, so a later first purchase is new.
  if (!s.flags['fix.coatingEntry']) {
    if (s.research.includes('r.coating.entry')) s.flags['coating.legacyGrade'] = Math.min(6, Math.max(s.ward, 1))
    s.flags['fix.coatingEntry'] = 1
  }
  migratePaintStars(s)
  s.researchDiscoveries = [...new Set((Array.isArray(s.researchDiscoveries) ? s.researchDiscoveries : [])
    .filter(id => typeof id === 'string' && discoverableResearch(id)))]
  const validDiscoveryTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
  const cleanDiscoveries = (raw: unknown, known: (id: string) => boolean): Record<string, number> =>
    Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
      .filter(([id, time]) => known(id) && validDiscoveryTime(time)))
  s.namedDiscoveries = cleanDiscoveries(s.namedDiscoveries, id => R.named.has(id))
  s.leyDiscoveries = cleanDiscoveries(s.leyDiscoveries, id => R.leyNamed.has(id))
  const legacyDiscoveryTime = validDiscoveryTime(s.lastSeen) ? s.lastSeen : validDiscoveryTime(s.created) ? s.created : 1
  // Formal collections from older saves remain discovered without reissuing their rewards.
  for (const entry of R.named.all()) if (s.named[entry.id] && !s.namedDiscoveries[entry.id])
    s.namedDiscoveries[entry.id] = validDiscoveryTime(s.named[entry.id]) ? s.named[entry.id] : legacyDiscoveryTime
  for (const entry of R.leyNamed.all()) if (s.flags[`ley.${entry.id}`] && !s.leyDiscoveries[entry.id])
    s.leyDiscoveries[entry.id] = legacyDiscoveryTime
  // Old saves can recover currently owned entries; history outlives the current research levels.
  s.researchHistory = [...new Set([
    ...(Array.isArray(s.researchHistory) ? s.researchHistory.filter(id => typeof id === 'string') : []),
    ...s.research,
  ])]
  s.guide = Array.isArray(s.guide?.done) ? s.guide : { done: [] }
  s.ward = Number.isFinite(s.ward) && s.ward >= 1 ? Math.floor(s.ward) : 1
  s.trials = s.trials && typeof s.trials === 'object' ? s.trials : {}
  s.life.ascensions = s.life.ascensions ?? 0
  s.life.unities = s.life.unities ?? 0
  const oldAlbumSteps = s.flags['fix.albumSteps'] || (s.flags['fix.courseGranularity'] ? 6 : 3)
  const granular = !!s.flags['fix.courseGranularity']
  const regraded = new Map<string, number>()
  if (!s.flags['fix.courseStages']) {
    for (const id of s.research) if (id.startsWith('r.course.')) s.researchLv[id] = R.research.get(id)?.levels ?? 1
    s.flags['fix.courseStages'] = 1
  }
  // Remap the paid fraction, not its historical bill. Each chapter records its
  // own old granularity so an already fine save is never scaled a second time.
  for (const chapter of [2, 3, 4, 5]) {
    const oldSteps = s.flags[`fix.courseSteps.${chapter}`] ||
      (chapter === 2 ? granular ? 16 : 2 : chapter === 5 ? granular ? 6 : 3 : granular ? 6 : 3)
    const steps = R.research.get(`r.course.${chapter}.1`)?.levels ?? oldSteps
    if (oldSteps !== steps) for (const id of s.research) if (id.startsWith(`r.course.${chapter}.`)) {
      s.researchLv[id] = Math.min(steps, Math.ceil((s.researchLv[id] ?? 1) * steps / oldSteps))
    }
    for (const r of R.research.all()) if (r.id.startsWith(`r.course.${chapter}.`)) regraded.set(r.id, steps / oldSteps)
    s.flags[`fix.courseSteps.${chapter}`] = steps
  }
  s.flags['fix.courseGranularity'] = 1
  const albumSteps = R.research.get('r.album.0.1')?.levels ?? 1
  if (oldAlbumSteps !== albumSteps) for (const id of s.research) if (id.startsWith('r.album.'))
    s.researchLv[id] = Math.min(albumSteps, Math.ceil((s.researchLv[id] ?? 1) * albumSteps / oldAlbumSteps))
  for (const r of R.research.all()) if (r.id.startsWith('r.album.')) regraded.set(r.id, albumSteps / oldAlbumSteps)
  s.flags['fix.albumSteps'] = albumSteps
  if (!s.flags['fix.crownRebuild']) {
    if (s.life.unities > 0) for (const [id, level] of Object.entries(s.upgrades)) {
      if (R.upgrades.get(id)?.rebuildGrowth) s.flags[`rebuild.${id}`] = Math.max(s.flags[`rebuild.${id}`] ?? 0, level)
    }
    s.flags['fix.crownRebuild'] = 1
  }
  if (!s.flags['fix.investmentRebuild']) {
    if (s.life.unities > 0) for (const [id, level] of Object.entries(s.upgrades)) {
      const u = R.upgrades.get(id)
      if (u?.rebuildGrowth && u.group !== 'crown') s.flags[`rebuild.${id}`] = Math.max(s.flags[`rebuild.${id}`] ?? 0, level)
    }
    s.flags['fix.investmentRebuild'] = 1
  }
  s.life.precisionBest = s.life.precisionBest ?? 1
  s.familiars = s.familiars ?? {}
  // The old ascension switch also bought crowns. Split its saved preference
  // once, while preserving any explicit choice for the new purchase switch.
  if (s.familiars['fam.crown'] === undefined && s.familiars['fam.ascend'] !== undefined)
    s.familiars['fam.crown'] = s.familiars['fam.ascend']
  s.automation = { ...base.automation, ...s.automation }
  // Additive preferences need no schema bump; each option keeps its own default.
  s.automation.clockProtectAscend = s.automation.clockProtectAscend !== false
  s.automation.scribeOnlyKnown = s.automation.scribeOnlyKnown === true
  s.automation.supply = s.automation.supply === true
  s.automation.supplyCurrency = typeof s.automation.supplyCurrency === 'string' ? s.automation.supplyCurrency : ''
  s.automation.supplyMode = s.automation.supplyMode === 'weights' ? 'weights' : 'goal'
  s.automation.supplyWeights = Object.fromEntries(Object.entries(s.automation.supplyWeights ?? {}).filter(([id, weight]) => R.resources.has(id) && Number.isFinite(weight) && weight >= 0 && weight <= 100))
  for (const key of ['target', 'ascendTarget', 'unityTarget'] as const) if (typeof s.automation[key] !== 'string') s.automation[key] = ''
  if (isRetiredInfinityResearch(s.automation.target) || R.research.get(s.automation.target)?.disabled) s.automation.target = ''
  if (s.pin && (isRetiredInfinityResearch(s.pin) || R.research.get(s.pin)?.disabled)) s.pin = undefined
  for (const key of ['ascendGain', 'unityGain'] as const) {
    const n = new Decimal(s.automation[key]); s.automation[key] = n.isFinite() && n.gte(1) ? n.toString() : '1'
  }
  s.automation.queue = Array.isArray(s.automation.queue) ? s.automation.queue.flatMap(raw => {
    const goal = cleanGoal(raw)
    if (!goal) return []
    if (goal.kind === 'research' && goal.level !== undefined && regraded.has(goal.id))
      return [{ ...goal, level: Math.min(R.research.must(goal.id).levels ?? 1, Math.ceil(goal.level * regraded.get(goal.id)!)) }]
    return [goal]
  }) : []
  // Move the clock's observations into the run so every reset clears them together.
  if (s.run.clockPeakLg === undefined) {
    const lg = s.flags['clock.peakLg'], peak = s.flags['clock.peak']
    if (Number.isFinite(lg)) s.run.clockPeakLg = lg
    else if (Number.isFinite(peak) && peak > 0) s.run.clockPeakLg = Math.log10(peak)
  }
  delete s.flags['clock.peakLg']
  delete s.flags['clock.peak']
  for (const key of ['peakLg', 'clockPeakLg'] as const) {
    const value = s.run[key]
    if (value !== undefined && (!(typeof value === 'number' || typeof value === 'string') || !new Decimal(value).isFinite()))
      delete s.run[key]
  }
  s.ley = s.ley ?? { pos: {}, lines: [] }
  s.leyPresets = cleanLeyPresets(j.leyPresets)
  s.supplyPlans = cleanSupplyPlans(j.supplyPlans)
  for (const plan of Object.values(s.supplyPlans)) normalizeMergerInputs(plan.blueprint)
  s.album = s.album ?? []
  for (const entry of s.album) cleanShapeNames(entry.doc)
  // Grandfather completed 0.1.0.2 portfolios. Their snapshots and bonus remain intact;
  // missing slots form a separate archive and never consume a new assignment slot.
  if (s.album.filter(e => e.slot === undefined).length >= 7 && s.album.some(e => e.slot === undefined && e.named.includes('named.yantra'))) s.flags.ending = 1
  if(originalArchive){
    const previous=s.heritage,record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
    const e=originalExploration,p=previous?.exploration
    const exploration={version:1 as const,named:{...p?.named,...record(e.named)},namedDiscoveries:{...p?.namedDiscoveries,...record(e.namedDiscoveries)},
      leyDiscoveries:{...p?.leyDiscoveries,...record(e.leyDiscoveries)},rules:{...p?.rules,...record(e.rules)},leyCollected:{...p?.leyCollected,...record(e.leyCollected)},
      techniques:[...new Set([...(p?.techniques??[]),...(Array.isArray(e.techniques)?e.techniques.filter((id:unknown)=>typeof id==='string'):[])])] as string[],
      researchDiscoveries:[...new Set([...(p?.researchDiscoveries??[]),...(Array.isArray(e.researchDiscoveries)?e.researchDiscoveries.filter((id:unknown)=>typeof id==='string'):[])])] as string[]}
    // The archived source includes every earlier archive; do not duplicate that tree.
    const originals=[{encoded:originalArchive,at:Date.now()}]
    s.heritage={version:1,originals,exploration,works:previous?.works??{version:1,unavailable:[]},
      report:previous?.report??{mode:'progress',designs:s.designOrder.length,archivedWorks:0,
        discoveries:new Set([...Object.keys(exploration.named),...Object.keys(exploration.namedDiscoveries)]).size+Object.keys(exploration.leyDiscoveries).length,skipped:[]}}
  }
  return s
}

/** A damaged draft must not prevent the rest of a save from loading. */
function cleanStudioDraft(raw: unknown, designs: GameState['designs']): StudioDraft | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const draft = raw as StudioDraft, doc = draft.doc
  const params = (p: unknown) => !!p && typeof p === 'object' && !Array.isArray(p) && Object.values(p).every(v => typeof v === 'number' && Number.isFinite(v))
  if (typeof draft.name !== 'string' || !doc || !Array.isArray(doc.shapes) || !Number.isInteger(doc.nextSeq) || doc.nextSeq < 1) return undefined
  if(!validDocumentPaint(doc))return undefined
  if (doc.shapes.some(s => !s || typeof s.id !== 'string' || typeof s.prim !== 'string' || !Number.isInteger(s.seq) || s.seq < 1 || !params(s.p) ||
    (s.ink && !validInkBands(s.ink)) ||
    (s.bind && (typeof s.bind.source !== 'string' || typeof s.bind.construct !== 'string' || !params(s.bind.args))))) return undefined
  try { for (const s of doc.shapes) { if (!R.primitives.has(s.prim)) return undefined; validateShapeParameters(s.prim, s.p, 'draft') } }
  catch { return undefined }
  cleanShapeNames(doc)
  cleanPurpose(doc, designs[draft.designId ?? '']?.doc?.purpose)
  return {
    folderId: typeof draft.folderId === 'string' ? draft.folderId : undefined,
    name: draft.name, doc: { ...doc, ins: cleanInscription(doc.ins) },
    designId: typeof draft.designId === 'string' && Object.prototype.hasOwnProperty.call(designs, draft.designId) && designs[draft.designId] ? draft.designId : undefined,
    solveEnabled: draft.solveEnabled !== false,
    trial: typeof draft.trial === 'string' && R.trials.has(draft.trial) ? draft.trial : undefined,
    ...(draft.editor?{editor:cleanDraftEditor(draft.editor,doc)}:{}),
  }
}


function cleanDraftEditor(raw:NonNullable<StudioDraft['editor']>,doc:SigilDoc):NonNullable<StudioDraft['editor']> {
  const out:NonNullable<StudioDraft['editor']>={},ids=new Set(doc.shapes.map(o=>o.id))
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return out
  if(typeof raw.tool==='string'&&raw.tool.length<=64)out.tool=raw.tool
  if(Array.isArray(raw.selection))out.selection=[...new Set(raw.selection.filter(id=>typeof id==='string'&&ids.has(id)))].slice(0,2048)
  if(typeof raw.snap==='boolean')out.snap=raw.snap
  if(typeof raw.guideMode==='boolean')out.guideMode=raw.guideMode
  if(raw.planarPaint&&typeof raw.planarPaint==='object'){
    const p=raw.planarPaint,clean=defaultPaintEditor()
    if(['fill','stroke','picker'].includes(p.mode))clean.mode=p.mode
    if(['fill','stroke'].includes(p.target))clean.target=p.target
    if(ELEMENTS.includes(p.color))clean.color=p.color
    if(['whole','section','range'].includes(p.range))clean.range=p.range
    if(Number.isFinite(p.strength)&&p.strength>0&&p.strength<=1)clean.strength=p.strength
    for(const key of ['rangeFrom','rangeTo'] as const)if(Number.isFinite(p[key])&&p[key]>=0&&p[key]<=1)clean[key]=p[key]
    if([1,2,3,4,5,6,8,12].includes(p.rotations))clean.rotations=p.rotations
    for(const key of ['erase','selectedOnly','mirror','showAreas','sourceSnap'] as const)if(typeof p[key]==='boolean')clean[key]=p[key]
    if(['region','band','confluence'].includes(p.fillRange))clean.fillRange=p.fillRange
    if(Number.isFinite(p.fusionWidth)&&p.fusionWidth>=.01&&p.fusionWidth<=.8)clean.fusionWidth=p.fusionWidth
    for(const key of ['cx','cy','axis'] as const)if(Number.isFinite(p[key])&&Math.abs(p[key])<1e6)clean[key]=p[key]
    out.planarPaint=clean
  }
  const v=raw.planarView
  if(v&&[v.zoom,v.px,v.py].every(Number.isFinite)&&v.zoom>=.35&&v.zoom<=12&&Math.abs(v.px)<1e6&&Math.abs(v.py)<1e6)out.planarView={zoom:v.zoom,px:v.px,py:v.py}
  return out
}

function cleanShapeNames(doc: SigilDoc | undefined): void {
  if (!Array.isArray(doc?.shapes)) return
  for (const shape of doc.shapes) {
    const name = cleanShapeName(shape.name)
    if (name) shape.name = name; else delete shape.name
  }
}

function cleanPurpose(doc: SigilDoc | undefined, fallback?: SigilDoc['purpose']): void {
  if (doc && doc.purpose !== 'amplifier' && doc.purpose !== 'processing') {
    if (fallback) doc.purpose = fallback
    else delete doc.purpose
  }
}

const b64encode = (u8: Uint8Array): string => {
  let bin = ''
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64decode = (s: string): Uint8Array => {
  const norm = s.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(norm + '==='.slice((norm.length + 3) % 4))
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  return u8
}

export const pack = (prefix: string, text: string) => `${prefix}${b64encode(zlibSync(strToU8(text), { level: 9 }))}`
export const unpack = (prefix: string, code: string, limit = SAVE_TEXT_LIMIT): string => {
  checkSaveText(code, limit)
  const c = code.trim()
  if (!c.startsWith(prefix)) throw new Error('prefix')
  return strFromU8(decodeSaveBytes(b64decode(c.slice(prefix.length)), limit))
}

export const exportSave = (s: GameState) => pack('SW1.', serialize(s))
export const importSave = (code: string): GameState => deserialize(unpack('SW1.', code))

const round = (x: number) => Math.round(x * 1e6) / 1e6

export function exportDesign(name: string, doc: SigilDoc): string {
  const slim = { n: name, ...(doc.areaPaint ? { a: doc.areaPaint } : {}), ...(doc.paint ? { q: doc.paint } : {}), ...(doc.purpose ? { u: doc.purpose } : {}), s: doc.shapes.map(s => ({ i: s.seq, p: s.prim, v: Object.fromEntries(Object.entries(s.p).map(([k, x]) => [k, round(x)])), ...(s.name ? { n: s.name } : {}), ...(s.guide ? { g: 1 } : {}), ...(s.bind ? { b: s.bind } : {}), ...(s.ink ? { k: s.ink } : {}), ...(s.paint ? { q: s.paint } : {}) })), ...(doc.ins?.text ? { w: doc.ins } : {}) }
  return pack('SWD1.', JSON.stringify(slim))
}

export function importDesign(code: string): { name: string; doc: SigilDoc } {
  const j = JSON.parse(unpack('SWD1.', code)) as { n: string; a?: SigilDoc['areaPaint']; u?: unknown; q?: SigilDoc['paint']; s: { i: number; p: string; v: Record<string, number>; n?: unknown; g?: number; b?: SigilDoc['shapes'][number]['bind']; k?: unknown; q?: SigilDoc['shapes'][number]['paint'] }[]; w?: unknown }
  if (j.s.some(x => x.k != null && !validInkBands(x.k))) throw new Error('Invalid pigment data')
  const shapes = j.s.filter(x => R.primitives.has(finitePrimitive(x.p))).map(x => ({ id: `s${x.i}`, seq: x.i, prim: x.p, p: x.v, ...(cleanShapeName(x.n) ? { name: cleanShapeName(x.n) } : {}), ...(x.g ? { guide: true } : {}), ...(x.b ? { bind: x.b } : {}), ...(x.k ? { ink: x.k as NonNullable<SigilDoc['shapes'][number]['ink']> } : {}), ...(x.q ? { paint: x.q } : {}) }))
  const nextSeq = shapes.reduce((a, s) => Math.max(a, s.seq), 0) + 1
  const ins = cleanInscription(j.w)
  const doc: SigilDoc = { shapes, nextSeq, ...(j.a !== undefined ? {areaPaint:j.a} : {}), ...(j.q ? { paint: j.q } : {}), ...(j.u === 'amplifier' || j.u === 'processing' ? { purpose: j.u } : {}), ...(ins ? { ins } : {}) }
  if (!validDocumentPaint(doc)) throw new Error('paint.invalid')
  retireInfinityDoc(doc)
  return { name: String(j.n ?? '').slice(0, 24), doc }
}

const LAYOUTS = ['mirror', 'ring', 'double', 'inner'] as const
const clampN = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined)
/** Validate an inscription read from a save or a share code. */
export function cleanInscription(w: unknown): InscriptionSpec | undefined {
  if (!w || typeof w !== 'object') return undefined
  const o = w as Record<string, unknown>
  const text = typeof o.text === 'string' ? [...o.text].slice(0, INSCRIPTION_MAX_CHARS).join('') : ''
  if (!text) return undefined
  const spec: InscriptionSpec = { text }
  if (typeof o.layout === 'string' && (LAYOUTS as readonly string[]).includes(o.layout)) spec.layout = o.layout as InscriptionSpec['layout']
  const start = clampN(o.start, -360, 360); if (start !== undefined) spec.start = start
  const size = clampN(o.size, 0.7, 1.4); if (size !== undefined) spec.size = size
  const offset = clampN(o.offset, -0.06, 0.06); if (offset !== undefined) spec.offset = offset
  return spec
}
