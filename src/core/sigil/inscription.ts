import { R } from '../registry'
import type { AnalyzeContext, ElementId, RuleHit, RuleState } from './types'

// ── The ring inscription («铭环») ──────────────────────────────────────────
// Two published mappings: free text → our own script (glyphs), then glyphs → effects.
//  1. text → glyphs: each glyph owns Latin letters (classical 24-letter alphabet: I/J and U/V
//     share a glyph) and optionally digits; whitespace and punctuation become word dividers;
//     every other character maps to a glyph by a stable hash of its code point.
//  2. glyphs → effects: each glyph belongs to a «house» (an element group, the amplifier
//     strength or the ward capacity). A house only acts on what the design actually has.
// Inscription grammar (words, periodic/palindromic text matching the figure's symmetry) is a set
// of rules in phase 'inscription', discovered by writing them, like every explore rule.

/** What a house strengthens. */
export type HouseTarget =
  | { kind: 'element'; elements: ElementId[] }
  | { kind: 'amp' }
  | { kind: 'capacity' }

export interface HouseDef {
  id: string
  nameKey: string
  /** Single-character label (Chinese), used in compact lists. */
  mark: string
  color: string
  order: number
  target: HouseTarget
}

/** Position of a glyph in its house: opening, middle, closing (起 · 承 · 合). */
export type GlyphMode = 0 | 1 | 2

export interface GlyphDef {
  id: string
  house: string
  mode: GlyphMode
  /** Latin letters written with this glyph (upper case). The first one is its canonical letter. */
  latin: string
  /** Digits written with this glyph. */
  digits?: number[]
  /** Stroke path (SVG path data, stroke only) in a 12 × 12 box, baseline at y = 12, top at y = 0. */
  d: string
  order: number
}

/** Longest inscription text kept (characters; dividers included). */
export const INSCRIPTION_MAX_CHARS = 72

export type InscriptionLayout = 'mirror' | 'ring' | 'double' | 'inner'

/** Inscription stored with a design. Only `text` affects analysis; the rest is presentation. */
export interface InscriptionSpec {
  text: string
  layout?: InscriptionLayout
  /** Start angle in degrees (layout-specific default when absent). */
  start?: number
  /** Glyph size multiplier (0.7 … 1.4). */
  size?: number
  /** Radial offset of the band, in ward units (−0.06 … 0.06). */
  offset?: number
}

/** Inscription limits from the economy (absent = locked). */
export interface InscriptionContext {
  slots: number
  cap: number
  /** House strength curve: mul = 1 + a · s^p. */
  a: number
  p: number
  /** Capacity house converts (mul − 1) into capacity at this ratio. */
  capRatio: number
}

export interface InsToken {
  /** Glyph id, or undefined for a word divider. */
  glyph?: string
  src: string
}

// ── Text → glyphs ─────────────────────────────────────────────────────────
let tables: { latin: Map<string, string>; digits: Map<number, string>; list: string[] } | undefined
let tablesSize = -1
function getTables() {
  const all = R.glyphs.all()
  if (!tables || tablesSize !== all.length) {
    const list = [...all].sort((a, b) => a.order - b.order)
    const latin = new Map<string, string>()
    const digits = new Map<number, string>()
    for (const g of list) {
      for (const ch of g.latin) latin.set(ch, g.id)
      for (const d of g.digits ?? []) digits.set(d, g.id)
    }
    tables = { latin, digits, list: list.map(g => g.id) }
    tablesSize = all.length
  }
  return tables
}

/** FNV-1a over the code point: stable across sessions, platforms and versions. */
export function codeHash(cp: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < 4; i++) {
    h ^= (cp >>> (i * 8)) & 0xff
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

const DIVIDER = /[\s\p{P}\p{Z}·•‧∙・]/u

/** Transliterate free text into glyph tokens. Runs of dividers collapse into one. */
export function transliterate(text: string): InsToken[] {
  const { latin, digits, list } = getTables()
  const out: InsToken[] = []
  for (const src of text) {
    const cp = src.codePointAt(0) ?? 0
    if (DIVIDER.test(src)) {
      if (out.length && out[out.length - 1].glyph !== undefined) out.push({ src })
      continue
    }
    const up = src.toUpperCase()
    let glyph = up.length === 1 ? latin.get(up) : undefined
    if (!glyph && src >= '0' && src <= '9') glyph = digits.get(cp - 48)
    if (!glyph) {
      // Latin letters with diacritics read as their base letter (é → E).
      const base = src.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
      if (base.length === 1) glyph = latin.get(base)
    }
    if (!glyph && list.length) glyph = list[codeHash(cp) % list.length]
    if (glyph) out.push({ glyph, src })
  }
  while (out.length && out[out.length - 1].glyph === undefined) out.pop()
  return out
}

/** Glyph count of a text (dividers excluded). */
export const glyphCount = (text: string) => transliterate(text).filter(t => t.glyph).length

// ── Glyphs → effects ──────────────────────────────────────────────────────
export interface InsGlyph { def: GlyphDef; idx: number; word: number }

/** Input of inscription-phase rules. */
export interface InscriptionInput {
  glyphs: InsGlyph[]
  /** Glyph indices (into `glyphs`) of each divider-separated word. */
  words: number[][]
  symmetry: { n: number; mirror: boolean }
  kind: 'generator' | 'amplifier' | 'processing'
}

export interface InsHouseResult {
  house: string
  /** Weighted glyph strength. */
  s: number
  /** Multiplier before the cap (house curve × grammar). */
  mul: number
  /** Effective multiplier after the cap (1 when the house has nothing to act on). */
  eff: number
  applies: boolean
}

export interface InscriptionResult {
  tokens: InsToken[]
  /** Glyphs written / glyphs counted (limited by slots). */
  written: number
  counted: number
  slots: number
  cap: number
  houses: InsHouseResult[]
  /** Product of active grammar multipliers. */
  grammar: number
  capacityMul: number
  /** Values the design would have without its inscription (quality P stays purely geometric). */
  raw: { total: number; m: number }
}

export function buildInscriptionInput(tokens: InsToken[], slots: number, symmetry: InscriptionInput['symmetry'], kind: InscriptionInput['kind']): InscriptionInput {
  const glyphs: InsGlyph[] = []
  const words: number[][] = [[]]
  for (const t of tokens) {
    if (glyphs.length >= slots) break
    if (t.glyph === undefined) { if (words[words.length - 1].length) words.push([]); continue }
    const def = R.glyphs.get(t.glyph)
    if (!def) continue
    words[words.length - 1].push(glyphs.length)
    glyphs.push({ def, idx: glyphs.length, word: words.length - 1 })
  }
  return { glyphs, words: words.filter(w => w.length), symmetry, kind }
}

export interface InsRuleLine { rule: string; state: RuleState; active: boolean; mul?: number; count?: number }

/**
 * Evaluate the inscription. `present` tells which houses have something to act on.
 * Returns per-house multipliers plus the grammar lines (for discovery and display).
 */
export function evalInscription(
  tokens: InsToken[], ins: InscriptionContext, ctx: AnalyzeContext, input: Omit<InscriptionInput, 'glyphs' | 'words'>,
  present: (h: HouseDef) => boolean,
): { result: Omit<InscriptionResult, 'raw' | 'tokens'>; lines: InsRuleLine[]; unknown: string[]; pending: string[] } {
  const inp = buildInscriptionInput(tokens, ins.slots, input.symmetry, input.kind)
  const weights = inp.glyphs.map(() => 1)
  let grammar = 1
  const lines: InsRuleLine[] = []
  const unknown: string[] = []
  const pending: string[] = []
  const tier = ctx.wardTier ?? 1
  const rules = R.rules.all().filter(r => r.phase === 'inscription' && (r.tier ?? 1) <= tier).sort((a, b) => a.order - b.order)
  for (const rule of rules) {
    const hits: RuleHit[] = rule.inscribe?.(inp, ctx) ?? []
    if (!hits.length) continue
    const state = ctx.ruleState(rule.id)
    const active = state === 'mastered'
    if (!active) (rule.discovery === 'explore' ? unknown : pending).push(rule.id)
    let mul = 1
    for (const h of hits) {
      if (h.mul) mul *= h.mul
      if (active && h.insWeight) for (const i of h.insWeight.idx) weights[i] = Math.max(weights[i], h.insWeight.w)
    }
    if (active) grammar *= mul
    lines.push({ rule: rule.id, state, active, mul: mul !== 1 ? mul : undefined, count: hits.length })
  }
  const houses: InsHouseResult[] = []
  let capacityMul = 1
  for (const h of [...R.houses.all()].sort((a, b) => a.order - b.order)) {
    let s = 0
    inp.glyphs.forEach((g, i) => { if (g.def.house === h.id) s += weights[i] })
    if (s <= 0) continue
    const mul = (1 + ins.a * s ** ins.p) * grammar
    const applies = present(h)
    const eff = applies ? Math.min(ins.cap, mul) : 1
    if (h.target.kind === 'capacity' && applies) capacityMul = 1 + ins.capRatio * (eff - 1)
    houses.push({ house: h.id, s, mul, eff, applies })
  }
  return {
    result: { written: tokens.filter(t => t.glyph).length, counted: inp.glyphs.length, slots: ins.slots, cap: ins.cap, houses, grammar, capacityMul },
    lines, unknown, pending,
  }
}
