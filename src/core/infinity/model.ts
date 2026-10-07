import Decimal from 'break_eternity.js'
import { R } from '../registry'
import type { Params } from '../sigil/types'

export type InkColor = 'gold' | 'blue' | 'red'
export interface InfinityPortal {
  id: string
  target: string
  x: number
  y: number
  scale: number
  rotation: number
  mirror: boolean
  swap: boolean
  color: InkColor
  /** Frozen transport coefficient certified from the original saved array. */
  feedback?: number
}
export interface InfinityModule {
  id: string
  name: string
  colors: InkColor[]
  portals: InfinityPortal[]
  native?: boolean
  drawing?: { prim: string; p: Params }[]
}
export interface InfinityProgram { name: string; root: string; modules: InfinityModule[] }
export interface InfinityState {
  version: 3
  unlocked: true
  reachedN0: number
  n0RitePending?: boolean
  sourceDesign: string
  ink: Decimal
  totalInk: Decimal
  studies: string[]
  active: InfinityProgram
  draft: InfinityProgram
  library: InfinityProgram[]
  nextId: number
  reachedN1?: number
  /** A finite prefix denotes a whole cylinder of complete infinite paths. */
  path: string[]
}

export const INFINITY_STUDIES = ['observe', 'blue', 'return', 'exchange', 'compensation', 'outlets', 'fractal'] as const
export type InfinityStudy = typeof INFINITY_STUDIES[number]
export const cloneProgram = (p: InfinityProgram): InfinityProgram => JSON.parse(JSON.stringify(p))

export function seedProgram(): InfinityProgram {
  return { name: '初始无穷容器', root: 'A', modules: [{ id: 'A', name: '母阵 A', colors: Array<InkColor>(6).fill('gold'),
    portals: [{ id: 'p1', target: 'A', x: -.4, y: 0, scale: .32, rotation: 0, mirror: false, swap: false, color: 'gold' }] }] }
}

export function newInfinity(program: InfinityProgram, at: number, sourceDesign: string): InfinityState {
  const active = cloneProgram(program)
  return { version: 3, unlocked: true, reachedN0: at, sourceDesign, n0RitePending: true,
    ink: new Decimal(25), totalInk: new Decimal(25), studies: [], active,
    draft: cloneProgram(active), library: [cloneProgram(active)], nextId: active.modules.length + 1, path: [] }
}

const color = (v: unknown): v is InkColor => v === 'gold' || v === 'blue' || v === 'red'
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/** Fail closed on malformed recursive graphs; never invent a hidden-content grant. */
export function readProgram(raw: unknown): InfinityProgram | undefined {
  if (!record(raw) || typeof raw.name !== 'string' || typeof raw.root !== 'string' || !Array.isArray(raw.modules)
    || !raw.modules.length || raw.modules.length > 128) return
  const modules: InfinityModule[] = [], ids = new Set<string>(), ports = new Set<string>()
  for (const m of raw.modules) {
    if (!record(m) || typeof m.id !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(m.id) || ids.has(m.id)
      || typeof m.name !== 'string' || !Array.isArray(m.colors) || ![3, 4, 6, 8].includes(m.colors.length)
      || !m.colors.every(color) || !Array.isArray(m.portals) || m.portals.length > 12) return
    ids.add(m.id)
    const portals: InfinityPortal[] = []
    for (const p of m.portals) {
      if (!record(p) || typeof p.id !== 'string' || !/^p\d{1,9}$/.test(p.id) || ports.has(p.id) || typeof p.target !== 'string'
        || !num(p.x, -1, 1) || !num(p.y, -1, 1) || !num(p.scale, .01, .95) || !num(p.rotation, -360, 360)
        || p.feedback !== undefined && !num(p.feedback, 0, Number.MAX_SAFE_INTEGER)
        || typeof p.mirror !== 'boolean' || typeof p.swap !== 'boolean' || !color(p.color)) return
      ports.add(p.id)
      portals.push({ id: p.id, target: p.target, x: p.x, y: p.y, scale: p.scale, rotation: p.rotation, mirror: p.mirror, swap: p.swap, color: p.color,
        ...(p.feedback !== undefined ? { feedback: p.feedback as number } : {}) })
    }
    const drawing = Array.isArray(m.drawing) ? m.drawing.slice(0, 2048).flatMap(s => {
      if (!record(s) || typeof s.prim !== 'string' || s.prim === 'sub' || !record(s.p)) return []
      const prim = R.primitives.get(s.prim), params = s.p
      if (!prim || !prim.params.every(p => s.prim === 'spiral' && p.key === 'w' && params.w === undefined
        || typeof params[p.key] === 'number' && Number.isFinite(params[p.key]))
        || !Object.values(params).every(v => typeof v === 'number' && Number.isFinite(v))) return []
      return [{ prim: s.prim, p: { ...params } as Params }]
    }) : undefined
    modules.push({ id: m.id, name: m.name.slice(0, 60), colors: [...m.colors] as InkColor[], portals,
      ...(m.native === true ? { native: true, drawing } : {}) })
  }
  if (!ids.has(raw.root)) return
  // Missing targets remain visible diagnostics in a draft, rather than silently rewiring it.
  return { name: raw.name.slice(0, 80), root: raw.root, modules }
}

export function readInfinity(raw: unknown): InfinityState | undefined {
  if (!record(raw) || raw.version !== 3 || raw.unlocked !== true || !num(raw.reachedN0, 0, Number.MAX_SAFE_INTEGER)
    || typeof raw.sourceDesign !== 'string' || !/^d\d+$/.test(raw.sourceDesign)) return
  const active = readProgram(raw.active), draft = readProgram(raw.draft)
  if (!active || !draft || !Array.isArray(raw.studies)) return
  const decimal = (v: unknown) => {
    try { const d = new Decimal(typeof v === 'string' || typeof v === 'number' ? v : 0); return d.isFinite() && d.gte(0) ? d : new Decimal(0) }
    catch { return new Decimal(0) }
  }
  const maxId = Math.max(1, ...[active, draft].flatMap(p => p.modules.flatMap(m => m.portals.map(e => Number(e.id.slice(1))))))
  const studies = [...new Set(raw.studies.filter((s): s is InfinityStudy => INFINITY_STUDIES.includes(s as InfinityStudy)))]
  return { version: 3, unlocked: true, reachedN0: raw.reachedN0, sourceDesign: raw.sourceDesign,
    n0RitePending: raw.n0RitePending === true || undefined,
    ink: decimal(raw.ink), totalInk: decimal(raw.totalInk), studies, active, draft,
    library: Array.isArray(raw.library) ? raw.library.slice(0, 24).map(readProgram).filter((p): p is InfinityProgram => !!p) : [],
    nextId: Math.max(maxId + 1, num(raw.nextId, 1, 1e9) ? Math.floor(raw.nextId) : 1),
    reachedN1: studies.includes('fractal') && num(raw.reachedN1, 0, Number.MAX_SAFE_INTEGER) ? raw.reachedN1 : undefined,
    path: Array.isArray(raw.path) ? raw.path.filter((p): p is string => typeof p === 'string').slice(0, 64) : [] }
}
