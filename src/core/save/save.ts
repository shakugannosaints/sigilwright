import Decimal from 'break_eternity.js'
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate'
import { R } from '../registry'
import { SCHEMA, initialRuleStates, newState } from '../economy/state'
import type { GameState } from '../economy/types'
import type { SigilDoc } from '../sigil/types'

type Json = Record<string, unknown>

const DEC_FIELDS: [keyof GameState, string][] = [['run', 'manaTotal'], ['run', 'insightTotal'], ['life', 'manaTotal'], ['life', 'stardustTotal']]

export function serialize(s: GameState): string {
  const out: Json = { ...s, res: Object.fromEntries(Object.entries(s.res).map(([k, v]) => [k, v.toString()])) }
  for (const a of new Set(DEC_FIELDS.map(f => f[0]))) out[a] = { ...(s[a] as object) }
  for (const [a, b] of DEC_FIELDS) (out[a] as Json)[b] = ((s[a] as unknown as Json)[b] as Decimal).toString()
  return JSON.stringify(out)
}

/** Ordered migrations: migrations[n] upgrades schema n → n+1. */
const migrations: Record<number, (j: Json) => Json> = {}

export function deserialize(text: string): GameState {
  let j = JSON.parse(text) as Json
  if (typeof j !== 'object' || j === null) throw new Error('bad save')
  let v = Number(j.schema ?? 1)
  while (v < SCHEMA) { j = migrations[v]?.(j) ?? j; v++ }
  const base = newState()
  const s: GameState = { ...base, ...(j as unknown as GameState) }
  s.schema = SCHEMA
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
  s.seen = Array.isArray(s.seen) ? s.seen : []
  s.guide = Array.isArray(s.guide?.done) ? s.guide : { done: [] }
  return s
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
  const slim = { n: name, s: doc.shapes.map(s => ({ i: s.seq, p: s.prim, v: Object.fromEntries(Object.entries(s.p).map(([k, x]) => [k, round(x)])), ...(s.guide ? { g: 1 } : {}), ...(s.bind ? { b: s.bind } : {}) })) }
  return pack('SWD1.', JSON.stringify(slim))
}

export function importDesign(code: string): { name: string; doc: SigilDoc } {
  const j = JSON.parse(unpack('SWD1.', code)) as { n: string; s: { i: number; p: string; v: Record<string, number>; g?: number; b?: SigilDoc['shapes'][number]['bind'] }[] }
  const shapes = j.s.filter(x => R.primitives.has(x.p)).map(x => ({ id: `s${x.i}`, seq: x.i, prim: x.p, p: x.v, ...(x.g ? { guide: true } : {}), ...(x.b ? { bind: x.b } : {}) }))
  const nextSeq = shapes.reduce((a, s) => Math.max(a, s.seq), 0) + 1
  return { name: String(j.n ?? '').slice(0, 24), doc: { shapes, nextSeq } }
}
