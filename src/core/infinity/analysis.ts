import type { InfinityModule, InfinityPortal, InfinityProgram, InkColor } from './model'

export type PortalReason = 'target' | 'boundary' | 'overlap' | 'colorLocked' | 'exchangeLocked' | 'palette' | 'angle' | 'alignment' | 'attenuation' | 'terminal' | 'unreachable'
export interface PortalResult { module: string; portal: InfinityPortal; gain: number; reason?: PortalReason; live: boolean }
export interface InfinityAnalysis {
  portals: PortalResult[]
  reachable: string[]
  sustained: boolean
  transformed: boolean
  blue: boolean
  twoColors: boolean
  branching: boolean
  fractal: boolean
  rate: number
  supply: number
  capacity: number
}

export const exchangeColor = (c: InkColor, swap: boolean): InkColor => swap && c !== 'gold' ? c === 'blue' ? 'red' : 'blue' : c
export const availableColor = (c: InkColor, studies: readonly string[]) => c === 'gold' || studies.includes(c === 'blue' ? 'blue' : 'return')

/** Exact finite template closure under rotation/reflection and a colour permutation. */
function matches(from: InfinityModule, to: InfinityModule, p: InfinityPortal): PortalReason | undefined {
  const n = from.colors.length
  if (n !== to.colors.length) return 'alignment'
  const shift = p.rotation / (360 / n)
  if (Math.abs(shift - Math.round(shift)) > 1e-7) return 'angle'
  for (let i = 0; i < n; i++) {
    const j = ((p.mirror ? -1 : 1) * (i - Math.round(shift)) % n + n) % n
    if (from.colors[i] !== exchangeColor(to.colors[j], p.swap)) return 'alignment'
  }
}

/** Shared local geometry and contribution checks for finite experiments and domains. */
export function inspectInfinityPortals(program: InfinityProgram, studies: readonly string[], floor: number): PortalResult[] {
  const modules = new Map(program.modules.map(m => [m.id, m])), portals: PortalResult[] = []
  for (const m of program.modules) for (const p of m.portals) {
    const to = modules.get(p.target), gain = (p.scale / floor) ** 2
    let reason: PortalReason | undefined
    if (!to) reason = 'target'
    else if (Math.hypot(p.x, p.y) + p.scale > .98 + 1e-8) reason = 'boundary'
    else if (m.portals.some(q => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < q.scale + p.scale + .015 - 1e-8)) reason = 'overlap'
    else if ([...m.colors, p.color, ...to.colors].some(c => !availableColor(c, studies))) reason = 'colorLocked'
    else if (p.swap && !studies.includes('exchange')) reason = 'exchangeLocked'
    else if (!m.colors.includes(p.color)) reason = 'palette'
    else reason = matches(m, to, p)
    if (!reason && gain < 1 - 1e-8) reason = 'attenuation'
    portals.push({ module: m.id, portal: p, gain, reason, live: false })
  }
  return portals
}

/** Finite graph certificate, independent of the renderer's expansion budget.
 * Strongly separated contractive portals preserve distinct infinite addresses.
 * A reachable recurrent component with two internal outgoing edges admits
 * repeated independent choices, including multi-module return cycles.
 */
export function analyzeInfinity(program: InfinityProgram, studies: readonly string[]): InfinityAnalysis {
  const portals = inspectInfinityPortals(program, studies, studies.includes('compensation') ? .22 : .3)
  const valid = portals.filter(p => !p.reason)
  const reachable = new Set<string>(), visit = (id: string) => {
    if (reachable.has(id)) return
    reachable.add(id)
    for (const e of valid) if (e.module === id) visit(e.portal.target)
  }
  visit(program.root)
  // Removing sinks computes all vertices with at least one infinite continuation.
  const live = new Set(reachable)
  let changed = true
  while (changed) {
    changed = false
    for (const id of live) if (!valid.some(e => e.module === id && live.has(e.portal.target))) { live.delete(id); changed = true }
  }
  for (const e of valid) {
    e.live = live.has(e.module) && live.has(e.portal.target)
    if (!e.live) e.reason = reachable.has(e.module) ? 'terminal' : 'unreachable'
  }
  const edges = valid.filter(e => e.live)
  // At most eight states; transitive closure avoids path enumeration altogether.
  const closure = new Map<string, Set<string>>()
  for (const id of live) {
    const seen = new Set<string>(), walk = (v: string) => {
      if (seen.has(v)) return
      seen.add(v)
      for (const e of edges) if (e.module === v) walk(e.portal.target)
    }
    walk(id); closure.set(id, seen)
  }
  let branching = false, fractal = false, transformed = false, blue = false
  for (const id of live) {
    const component = new Set([...live].filter(v => closure.get(id)?.has(v) && closure.get(v)?.has(id)))
    const internal = edges.filter(e => component.has(e.module) && component.has(e.portal.target))
    const recurrent = component.size > 1 || internal.some(e => e.module === e.portal.target)
    if (!recurrent) continue
    transformed ||= internal.some(e => e.portal.mirror || Math.abs(e.portal.rotation % 360) > 1e-7)
    blue ||= internal.some(e => e.portal.color === 'blue')
    const split = [...component].some(v => internal.filter(e => e.module === v).length >= 2)
    branching ||= split
    fractal ||= split && internal.some(e => e.portal.color === 'blue') && internal.some(e => e.portal.color === 'red')
  }
  const sustained = live.has(program.root), capacity = studies.includes('outlets') ? 16 : 4
  const supply = sustained ? edges.reduce((sum, e) => sum + 2 * Math.min(2, e.gain), 0) : 0
  return { portals, reachable: [...reachable], sustained, transformed, blue, branching, fractal,
    twoColors: edges.some(e => e.portal.color === 'red') && edges.some(e => e.portal.color === 'blue'), supply, capacity,
    rate: Math.min(capacity, supply) }
}

const cache = new WeakMap<InfinityProgram, { key: string; analysis: InfinityAnalysis }>()
export function infinityAnalysis(program: InfinityProgram, studies: readonly string[]): InfinityAnalysis {
  const key = studies.join('|'), old = cache.get(program)
  if (old?.key === key) return old.analysis
  const analysis = analyzeInfinity(program, studies)
  cache.set(program, { key, analysis }); return analysis
}

/** Keep only a valid live prefix, including after edits or importing a save. */
export function traceInfinity(program: InfinityProgram, studies: readonly string[], prefix: readonly string[]) {
  const analysis = infinityAnalysis(program, studies), path: string[] = []
  let module = program.root
  for (const id of prefix.slice(0, 64)) {
    const edge = analysis.portals.find(e => e.module === module && e.portal.id === id && e.live)
    if (!edge) break
    path.push(id); module = edge.portal.target
  }
  return { module, path, choices: analysis.portals.filter(e => e.module === module && e.live) }
}
