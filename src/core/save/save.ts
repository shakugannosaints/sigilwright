import Decimal from 'break_eternity.js'
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate'
import { R } from '../registry'
import { SCHEMA, initialRuleStates, newState } from '../economy/state'
import type { GameState, StudioDraft } from '../economy/types'
import type { SigilDoc } from '../sigil/types'
import { INSCRIPTION_MAX_CHARS, type InscriptionSpec } from '../sigil/inscription'
import { cleanLeyPresets } from '../ley/presets'
import { readSpeedrun } from '../economy/speedrun'
import type { SpeedrunState } from '../economy/speedrun'

type Json = Record<string, unknown>

const DEC_FIELDS: [keyof GameState, string][] = [['run', 'manaTotal'], ['run', 'insightTotal'], ['life', 'manaTotal'], ['life', 'stardustTotal'], ['life', 'crownTotal'], ['life', 'sealTotal']]
const runLogs = new WeakMap<SpeedrunState, { steps: SpeedrunState['steps']; count: number; log: string }>()

/** Compress immutable, append-only operation history; elapsed time remains cheap to save. */
function storedSpeedrun(run: SpeedrunState) {
  let cached = runLogs.get(run)
  if (!cached || cached.steps !== run.steps || cached.count !== run.steps.length) {
    const log = 'SWR1.' + b64encode(zlibSync(strToU8(JSON.stringify(run.steps)), { level: 1 }))
    cached = { steps: run.steps, count: run.steps.length, log }
    runLogs.set(run, cached)
  }
  return { version: run.version, elapsed: run.elapsed, finishedAt: run.finishedAt, stepCount: run.steps.length, log: cached.log }
}

/** Accept both plain initial logs and their compressed local-save representation. */
export function readStoredSpeedrun(raw: unknown): SpeedrunState | undefined {
  const r = raw as Record<string, unknown> | undefined
  if (r && typeof r.log === 'string') {
    const steps = JSON.parse(unpack('SWR1.', r.log))
    if (!Array.isArray(steps) || steps.length !== r.stepCount) throw new Error('bad speedrun count')
    return readSpeedrun({ version: r.version, elapsed: r.elapsed, finishedAt: r.finishedAt, steps })
  }
  return readSpeedrun(raw)
}

export function serialize(s: GameState): string {
  const out: Json = { ...s, res: Object.fromEntries(Object.entries(s.res).map(([k, v]) => [k, v.toString()])) }
  if (s.speedrun) out.speedrun = storedSpeedrun(s.speedrun)
  for (const a of new Set(DEC_FIELDS.map(f => f[0]))) out[a] = { ...(s[a] as object) }
  for (const [a, b] of DEC_FIELDS) (out[a] as Json)[b] = ((s[a] as unknown as Json)[b] as Decimal).toString()
  return JSON.stringify(out)
}

/** Ordered migrations: migrations[n] upgrades schema n → n+1. */
const migrations: Record<number, (j: Json) => Json> = {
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
}

export function deserialize(text: string): GameState {
  let j = JSON.parse(text) as Json
  if (typeof j !== 'object' || j === null) throw new Error('bad save')
  let v = Number(j.schema ?? 1)
  while (v < SCHEMA) { j = migrations[v]?.(j) ?? j; v++ }
  const base = newState()
  const s: GameState = { ...base, ...(j as unknown as GameState) }
  s.schema = SCHEMA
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
  s.blueprint = s.blueprint ?? base.blueprint
  s.designs = s.designs ?? {}
  s.designOrder = (s.designOrder ?? []).filter(id => s.designs[id])
  s.studioDraft = cleanStudioDraft(s.studioDraft, s.designs)
  s.seen = Array.isArray(s.seen) ? s.seen : []
  s.techniques = Array.isArray(s.techniques) ? s.techniques : []
  s.researchLv = s.researchLv && typeof s.researchLv === 'object' ? s.researchLv : {}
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
  s.life.precisionBest = s.life.precisionBest ?? 1
  s.familiars = s.familiars ?? {}
  s.automation = { ...base.automation, ...s.automation }
  // Additive preferences need no schema bump; each option keeps its own default.
  s.automation.clockProtectAscend = s.automation.clockProtectAscend !== false
  s.automation.scribeOnlyKnown = s.automation.scribeOnlyKnown === true
  // Move the clock's observations into the run so every reset clears them together.
  if (s.run.clockPeakLg === undefined) {
    const lg = s.flags['clock.peakLg'], peak = s.flags['clock.peak']
    if (Number.isFinite(lg)) s.run.clockPeakLg = lg
    else if (Number.isFinite(peak) && peak > 0) s.run.clockPeakLg = Math.log10(peak)
  }
  delete s.flags['clock.peakLg']
  delete s.flags['clock.peak']
  s.ley = s.ley ?? { pos: {}, lines: [] }
  s.leyPresets = cleanLeyPresets(j.leyPresets)
  s.album = s.album ?? []
  // Grandfather completed 1.0.2 portfolios. Their snapshots and bonus remain intact;
  // missing slots form a separate archive and never consume a new assignment slot.
  if (s.album.filter(e => e.slot === undefined).length >= 7 && s.album.some(e => e.slot === undefined && e.named.includes('named.yantra'))) s.flags.ending = 1
  return s
}

/** A damaged draft must not prevent the rest of a save from loading. */
function cleanStudioDraft(raw: unknown, designs: GameState['designs']): StudioDraft | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const draft = raw as StudioDraft, doc = draft.doc
  const params = (p: unknown) => !!p && typeof p === 'object' && !Array.isArray(p) && Object.values(p).every(v => typeof v === 'number' && Number.isFinite(v))
  if (typeof draft.name !== 'string' || !doc || !Array.isArray(doc.shapes) || !Number.isInteger(doc.nextSeq) || doc.nextSeq < 1) return undefined
  if (doc.shapes.some(s => !s || typeof s.id !== 'string' || typeof s.prim !== 'string' || !Number.isInteger(s.seq) || s.seq < 1 || !params(s.p) ||
    (s.bind && (typeof s.bind.source !== 'string' || typeof s.bind.construct !== 'string' || !params(s.bind.args))))) return undefined
  return {
    name: draft.name, doc: { ...doc, ins: cleanInscription(doc.ins) },
    designId: typeof draft.designId === 'string' && Object.prototype.hasOwnProperty.call(designs, draft.designId) && designs[draft.designId] ? draft.designId : undefined,
    trial: typeof draft.trial === 'string' && R.trials.has(draft.trial) ? draft.trial : undefined,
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

const pack = (prefix: string, text: string) => `${prefix}${b64encode(zlibSync(strToU8(text), { level: 9 }))}`
const unpack = (prefix: string, code: string): string => {
  const c = code.trim()
  if (!c.startsWith(prefix)) throw new Error('prefix')
  return strFromU8(unzlibSync(b64decode(c.slice(prefix.length))))
}

export const exportSave = (s: GameState) => pack('SW1.', serialize(s))
export const importSave = (code: string): GameState => deserialize(unpack('SW1.', code))

const round = (x: number) => Math.round(x * 1e6) / 1e6

export function exportDesign(name: string, doc: SigilDoc): string {
  const slim = { n: name, s: doc.shapes.map(s => ({ i: s.seq, p: s.prim, v: Object.fromEntries(Object.entries(s.p).map(([k, x]) => [k, round(x)])), ...(s.guide ? { g: 1 } : {}), ...(s.bind ? { b: s.bind } : {}) })), ...(doc.ins?.text ? { w: doc.ins } : {}) }
  return pack('SWD1.', JSON.stringify(slim))
}

export function importDesign(code: string): { name: string; doc: SigilDoc } {
  const j = JSON.parse(unpack('SWD1.', code)) as { n: string; s: { i: number; p: string; v: Record<string, number>; g?: number; b?: SigilDoc['shapes'][number]['bind'] }[]; w?: unknown }
  const shapes = j.s.filter(x => R.primitives.has(x.p)).map(x => ({ id: `s${x.i}`, seq: x.i, prim: x.p, p: x.v, ...(x.g ? { guide: true } : {}), ...(x.b ? { bind: x.b } : {}) }))
  const nextSeq = shapes.reduce((a, s) => Math.max(a, s.seq), 0) + 1
  const ins = cleanInscription(j.w)
  return { name: String(j.n ?? '').slice(0, 24), doc: { shapes, nextSeq, ...(ins ? { ins } : {}) } }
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
