import type { LeyLine, LeyPoint, LeyState, LeyVec } from './ley'
import type { LeyRole } from './presets'
import { distance, LEY_RADIUS, onStroke, polar, TAU, validStroke } from './geometry'
import { pack, unpack } from '../save/save'

const LAYOUT = 'SWLP1.'
export const LEY_SHARE_TEXT_LIMIT = 128 * 1024
export const LEY_SHARE_LINE_LIMIT = 512
type Pair = [number, number]
type LineData = { a: Pair; b: Pair; kind?: 'segment' | 'arc'; bulge?: number }
type Slot = { id: string; role: LeyRole; at: Pair }
const pair = (p: LeyVec): Pair => [p.x, p.y]
const vec = ([x, y]: Pair): LeyVec => ({ x, y })
const point = (v: unknown): v is Pair => Array.isArray(v) && v.length === 2 &&
  v.every(Number.isFinite) && Math.hypot(v[0], v[1]) <= 1.001

function readLines(data: unknown, version: 1 | 2): LeyLine[] {
  if (!Array.isArray(data) || data.length > LEY_SHARE_LINE_LIMIT) throw new Error('invalid ley lines')
  return data.map((l: LineData, i) => {
    if (!l || !point(l.a) || !point(l.b) || (version === 1 && l.kind !== undefined) ||
      (l.kind !== 'arc' && l.bulge !== undefined) || (l.kind !== undefined && l.kind !== 'arc' && l.kind !== 'segment'))
      throw new Error('invalid ley line')
    const line = { id: `shared-line-${i + 1}`, a: vec(l.a), b: vec(l.b),
      ...(l.kind ? { kind: l.kind } : {}), ...(l.kind === 'arc' ? { bulge: l.bulge } : {}) }
    if (!validStroke(line)) throw new Error('invalid ley line geometry')
    return line
  })
}

function writeLines(lines: readonly LeyLine[]): LineData[] {
  return lines.map(l => ({ a: pair(l.a), b: pair(l.b), ...(l.kind ? { kind: l.kind } : {}),
    ...(l.kind === 'arc' ? { bulge: l.bulge } : {}) }))
}

function encode(prefix: string, data: object) {
  const text = JSON.stringify(data)
  const code = pack(prefix, text)
  if (code.length > LEY_SHARE_TEXT_LIMIT || new TextEncoder().encode(text).length > LEY_SHARE_TEXT_LIMIT)
    throw new Error('ley share too large')
  return code
}

/** Legacy drawings contain no node information. */
export function exportLeyLines(lines: readonly LeyLine[]): string {
  const version = lines.some(l => l.kind) ? 2 : 1
  const data = writeLines(lines)
  readLines(data, version)
  return encode(version === 1 ? 'SWL1.' : 'SWL2.', { version, lines: data })
}

export function importLeyLines(code: string): LeyLine[] {
  const version = code.trim().startsWith('SWL2.') ? 2 : 1
  const data = JSON.parse(unpack(version === 1 ? 'SWL1.' : 'SWL2.', code, LEY_SHARE_TEXT_LIMIT))
  if (data?.version !== version) throw new Error('invalid ley version')
  return readLines(data.lines, version)
}

function checkSlots(slots: unknown): asserts slots is Slot[] {
  if (!Array.isArray(slots) || slots.length > 512) throw new Error('invalid ley slots')
  const seen = new Set<string>()
  for (const s of slots) {
    if (!s || typeof s.id !== 'string' || !s.id || s.id.length > 128 || seen.has(s.id) ||
      !['generator', 'amplifier', 'unknown'].includes(s.role) || !point(s.at)) throw new Error('invalid ley slot')
    seen.add(s.id)
  }
}

export function exportLeyLayout(layout: LeyState, roles: Record<string, LeyRole>, name = ''): string {
  const slots = Object.entries(layout.pos).map(([id, p]) => ({ id, role: roles[id] ?? 'unknown', at: pair(p) }))
  checkSlots(slots)
  const lines = writeLines(layout.lines)
  readLines(lines, 2)
  return encode(LAYOUT, { version: 1, name: name.slice(0, 40), slots, lines })
}

export function readLeyShare(code: string) {
  if (!code.trim().startsWith(LAYOUT)) return { name: '', slots: undefined, lines: importLeyLines(code) }
  const data = JSON.parse(unpack(LAYOUT, code, LEY_SHARE_TEXT_LIMIT))
  if (data?.version !== 1 || typeof data.name !== 'string' || data.name.length > 40) throw new Error('invalid ley layout')
  const slots: unknown = data.slots
  checkSlots(slots)
  return { name: data.name as string, slots, lines: readLines(data.lines, 2) }
}

// Keep spare nodes off the drawing where possible. Reserve even unfilled slots.
function sparePosition(p: LeyVec, occupied: LeyVec[], lines: LeyLine[]): LeyVec {
  const gap = 2 * LEY_RADIUS + .01
  const free = (q: LeyVec) => occupied.every(o => distance(o, q) >= gap)
  const clear = (q: LeyVec) => !lines.some(l => onStroke(l, q, LEY_RADIUS))
  if (free(p) && clear(p)) return p
  let best: LeyVec | undefined, score = Infinity
  for (let ring = 8; ring >= 0; ring--) {
    const radius = ring * gap, count = Math.max(1, Math.floor(TAU * ring))
    for (let i = 0; i < count; i++) {
      const q = polar({ x: 0, y: 0 }, radius, TAU * i / count)
      const d = distance(p, q)
      if (d >= score || !free(q)) continue
      const cost = d + (clear(q) ? 0 : 2)
      if (cost < score) { best = q; score = cost }
    }
  }
  return best ?? p
}

export function matchLeyLayout(slots: Slot[], lines: LeyLine[], points: LeyPoint[], roles: Record<string, LeyRole>) {
  const available = new Map(points.map(p => [p.id, p]))
  const positions = new Map<string, LeyVec>()
  // Reserve all exact matches before assigning any other node of the same type.
  const vacant: Slot[] = []
  for (const s of slots) {
    const p = available.get(s.id)
    if (p && roles[p.id] === s.role) {
      positions.set(p.id, vec(s.at))
      available.delete(p.id)
    } else vacant.push(s)
  }
  const empty: LeyVec[] = []
  for (const s of vacant) {
    const p = s.role !== 'unknown' && points.find(q => available.has(q.id) && roles[q.id] === s.role)
    if (!p) { empty.push(vec(s.at)); continue }
    positions.set(p.id, vec(s.at))
    available.delete(p.id)
  }
  const occupied = slots.map(s => vec(s.at))
  const matched = positions.size
  for (const p of available.values()) {
    const { x, y } = sparePosition(p, occupied, lines)
    positions.set(p.id, { x, y })
    occupied.push({ x, y })
  }
  return { pos: Object.fromEntries(positions), matched, empty, extra: available.size }
}
