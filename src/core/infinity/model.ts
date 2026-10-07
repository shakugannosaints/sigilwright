import Decimal from 'break_eternity.js'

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
}
export interface InfinityModule {
  id: string
  name: string
  colors: InkColor[]
  portals: InfinityPortal[]
}
export interface InfinityProgram { name: string; root: string; modules: InfinityModule[] }
export interface InfinityState {
  version: 2
  unlocked: true
  thresholdStudies: ThresholdStudy[]
  reachedN0?: number
  n0RitePending?: boolean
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
export const THRESHOLD_STUDIES = ['scale', 'precision', 'feedback', 'recursion', 'anchor'] as const
export type ThresholdStudy = typeof THRESHOLD_STUDIES[number]
export const cloneProgram = (p: InfinityProgram): InfinityProgram => JSON.parse(JSON.stringify(p))

export function seedProgram(): InfinityProgram {
  return { name: '初始无穷容器', root: 'A', modules: [{ id: 'A', name: '母阵 A', colors: Array<InkColor>(6).fill('gold'),
    portals: [{ id: 'p1', target: 'A', x: -.4, y: 0, scale: .32, rotation: 0, mirror: false, swap: false, color: 'gold' }] }] }
}

export function newInfinity(): InfinityState {
  const active = seedProgram()
  active.name = '有限回环实验'
  active.modules[0].portals[0].target = 'B'
  active.modules[0].portals[0].scale = .24
  active.modules.push({ id: 'B', name: '母阵 B', colors: Array<InkColor>(6).fill('gold'), portals: [] })
  return { version: 2, unlocked: true, thresholdStudies: [], ink: new Decimal(0), totalInk: new Decimal(0), studies: [], active,
    draft: cloneProgram(active), library: [cloneProgram(active)], nextId: 2, path: [] }
}

const color = (v: unknown): v is InkColor => v === 'gold' || v === 'blue' || v === 'red'
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/** Fail closed on malformed recursive graphs; never invent a hidden-content grant. */
export function readProgram(raw: unknown): InfinityProgram | undefined {
  if (!record(raw) || typeof raw.name !== 'string' || typeof raw.root !== 'string' || !Array.isArray(raw.modules)
    || !raw.modules.length || raw.modules.length > 8) return
  const modules: InfinityModule[] = [], ids = new Set<string>(), ports = new Set<string>()
  for (const m of raw.modules) {
    if (!record(m) || typeof m.id !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(m.id) || ids.has(m.id)
      || typeof m.name !== 'string' || !Array.isArray(m.colors) || ![3, 4, 6, 8].includes(m.colors.length)
      || !m.colors.every(color) || !Array.isArray(m.portals) || m.portals.length > 12) return
    ids.add(m.id)
    const portals: InfinityPortal[] = []
    for (const p of m.portals) {
      if (!record(p) || typeof p.id !== 'string' || !/^p\d{1,9}$/.test(p.id) || ports.has(p.id) || typeof p.target !== 'string'
        || !num(p.x, -1, 1) || !num(p.y, -1, 1) || !num(p.scale, .12, .65) || !num(p.rotation, -360, 360)
        || typeof p.mirror !== 'boolean' || typeof p.swap !== 'boolean' || !color(p.color)) return
      ports.add(p.id)
      portals.push({ id: p.id, target: p.target, x: p.x, y: p.y, scale: p.scale, rotation: p.rotation, mirror: p.mirror, swap: p.swap, color: p.color })
    }
    modules.push({ id: m.id, name: m.name.slice(0, 60), colors: [...m.colors] as InkColor[], portals })
  }
  if (!ids.has(raw.root)) return
  // Missing targets remain visible diagnostics in a draft, rather than silently rewiring it.
  return { name: raw.name.slice(0, 80), root: raw.root, modules }
}

export function readInfinity(raw: unknown): InfinityState | undefined {
  if (!record(raw) || ![1, 2].includes(raw.version as number) || raw.unlocked !== true) return
  const active = readProgram(raw.active), draft = readProgram(raw.draft)
  if (!active || !draft || !Array.isArray(raw.studies)) return
  const decimal = (v: unknown) => {
    try { const d = new Decimal(typeof v === 'string' || typeof v === 'number' ? v : 0); return d.isFinite() && d.gte(0) ? d : new Decimal(0) }
    catch { return new Decimal(0) }
  }
  const maxId = Math.max(1, ...[active, draft].flatMap(p => p.modules.flatMap(m => m.portals.map(e => Number(e.id.slice(1))))))
  // The first prototype already granted N0. Grandfather those saves without a
  // second payment, reset or ceremony. New saves need the ordered foundation.
  const thresholdStudies: ThresholdStudy[] = []
  for (const id of THRESHOLD_STUDIES) {
    if (raw.version !== 1 && (!Array.isArray(raw.thresholdStudies) || !raw.thresholdStudies.includes(id))) break
    thresholdStudies.push(id)
  }
  const reachedN0 = raw.version === 1 ? 0 : thresholdStudies.length === THRESHOLD_STUDIES.length && num(raw.reachedN0, 0, Number.MAX_SAFE_INTEGER) ? raw.reachedN0 : undefined
  const studies = reachedN0 === undefined ? [] : [...new Set(raw.studies.filter((s): s is InfinityStudy => INFINITY_STUDIES.includes(s as InfinityStudy)))]
  return { version: 2, unlocked: true, thresholdStudies, reachedN0,
    n0RitePending: raw.version === 2 && reachedN0 !== undefined && raw.n0RitePending === true || undefined,
    ink: reachedN0 === undefined ? new Decimal(0) : decimal(raw.ink), totalInk: reachedN0 === undefined ? new Decimal(0) : decimal(raw.totalInk), studies, active, draft,
    library: Array.isArray(raw.library) ? raw.library.slice(0, 24).map(readProgram).filter((p): p is InfinityProgram => !!p) : [],
    nextId: Math.max(maxId + 1, num(raw.nextId, 1, 1e9) ? Math.floor(raw.nextId) : 1),
    reachedN1: studies.includes('fractal') && num(raw.reachedN1, 0, Number.MAX_SAFE_INTEGER) ? raw.reachedN1 : undefined,
    path: Array.isArray(raw.path) ? raw.path.filter((p): p is string => typeof p === 'string').slice(0, 64) : [] }
}
