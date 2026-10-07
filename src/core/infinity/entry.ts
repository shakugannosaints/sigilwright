import Decimal from 'break_eternity.js'
import type { Game } from '../economy/game'
import { applyReset } from '../economy/reset'
import { newState } from '../economy/state'
import { analyze } from '../sigil/analyze'
import { cloneDoc, resolveDoc } from '../sigil/ops'
import { ELEMENTS, type ShapeDef, type SigilAnalysis, type SigilDoc } from '../sigil/types'
import { newInfinity, type InfinityProgram } from './model'

export const BOUNDARY_STUDIES = ['r.boundary.scale', 'r.boundary.precision', 'r.boundary.feedback', 'r.boundary.recursion', 'r.boundary.anchor'] as const
interface Edge { from: string; to: string; shape: ShapeDef; feedback?: number }

/** Certify the saved native reference graph, never the draft or an infinite
 * expansion. Local generator channels seed a finite fixed point; an active,
 * contractive return path must retain at least one contribution per lap. */
export function savedInfinityProgram(g: Game, root: string): InfinityProgram | undefined {
  if (!g.state.flags.ending || !BOUNDARY_STUDIES.every(id => g.hasResearch(id)) || g.precision() > 0
    || g.stats.get('sub.cycles') < 1 || g.subTransfer().power < 1 || g.ctx().ruleState('core.sub') !== 'mastered') return
  const documents = new Map<string, SigilDoc>(), raw = new Map<string, Edge[]>(), pending = [root]
  for (let i = 0; i < pending.length; i++) {
    const id = pending[i], saved = g.state.designs[id]
    if (documents.has(id) || !saved) continue
    if (documents.size >= 128) return
    const doc = resolveDoc(cloneDoc(saved.doc))
    if (doc.shapes.some(s => !s.guide && !g.isUnlocked('prim', s.prim))) return
    documents.set(id, doc)
    const edges = doc.shapes.filter(s => !s.guide && s.prim === 'sub' && Number.isSafeInteger(s.p.did)
      && s.p.r > 0 && s.p.r < 1 && Math.hypot(s.p.cx, s.p.cy) + s.p.r <= 1 + 1e-9)
      .map(shape => ({ from: id, to: `d${shape.p.did}`, shape }))
    raw.set(id, edges)
    for (const e of edges) if (!documents.has(e.to)) pending.push(e.to)
  }
  if (!documents.has(root)) return
  // Reject a finite tree before running any geometry analysis on the save path.
  const returning = (edges: Map<string, Edge[]>): Edge[] | undefined => {
    const visited = new Set<string>(), active = new Set<string>(), route: Edge[] = []
    const walk = (id: string): Edge[] | undefined => {
      if (active.has(id)) return [...route]
      if (visited.has(id)) return
      visited.add(id); active.add(id)
      for (const edge of edges.get(id) ?? []) {
        route.push(edge)
        const result = walk(edge.to)
        if (result) return result
        route.pop()
      }
      active.delete(id)
    }
    return walk(root)
  }
  if (!returning(raw)) return
  const ctx = { ...g.ctx(), localSubLoad: true, sub: () => null }
  const local = new Map<string, SigilAnalysis>(), channels = new Map<string, Set<string>>()
  for (const [id, doc] of documents) {
    const a = analyze({ ...doc, shapes: doc.shapes.filter(s => s.prim !== 'sub') }, ctx, { namedFilter: () => false })
    local.set(id, a)
    channels.set(id, new Set(a.kind === 'generator' ? ELEMENTS.filter(e => a.output[e] > 0) : []))
  }
  // Every non-empty channel has a finite path to a real local generator.
  let changed = true
  while (changed) {
    changed = false
    for (const [id, edges] of raw) if (local.get(id)?.kind === 'generator') for (const edge of edges)
      for (const e of channels.get(edge.to) ?? []) if (!channels.get(id)!.has(e)) { channels.get(id)!.add(e); changed = true }
  }
  const context = { ...ctx, subIdentity: (did: number) => `native:${did}`, sub: (did: number) => {
    const id = `d${did}`, colors = channels.get(id), a = local.get(id)
    return colors?.size && a?.kind === 'generator' ? { output: Object.fromEntries(ELEMENTS.map(e => [e, Number(colors.has(e))])) as SigilAnalysis['output'],
      total: colors.size, load: 0, expandedLoad: 0, sym: a.features.geometry?.order ?? 1, geometry: a.features.geometry } : null
  } }
  const live = new Map<string, Edge[]>(), coupling = g.subTransfer().coupling
  for (const [id, doc] of documents) {
    const a = analyze(doc, context, { namedFilter: () => false })
    if (a.kind !== 'generator') continue
    const eta = a.load > a.capacity && a.load > 0 ? (a.capacity / a.load) ** 2 : 1
    const valid: Edge[] = []
    for (const edge of raw.get(id) ?? []) {
      const cores = a.cores.filter(c => c.core.kind === 'sub' && c.core.shapeIds.includes(edge.shape.id))
      if (!cores.length) continue
      const structure = coupling === 'source' ? 1 : Math.min(...cores.map(c => c.muls.reduce((value, m) => value * m.mul, 1)))
      const coefficient = ctx.tune('core.sub.eff', 1) * eta * structure * Math.min(1, a.factors?.global ?? 1)
      if (!Number.isFinite(coefficient) || coefficient <= 0 || edge.shape.p.r ** 2 * coefficient < 1 - 1e-8) continue
      valid.push({ ...edge, feedback: coefficient * .3 ** 2 })
    }
    live.set(id, valid)
  }
  const route = returning(live)
  if (!route) return
  const ids = [...new Set(route.map(e => e.from))]
  return { name: g.state.designs[root].name, root, modules: ids.map(id => {
    const edge = route.find(e => e.from === id)!, p = edge.shape.p
    return { id, name: g.state.designs[id].name, colors: Array(6).fill('gold'), native: true,
      drawing: documents.get(id)!.shapes.filter(s => !s.guide && s.prim !== 'sub').map(s => ({ prim: s.prim, p: { ...s.p } })),
      portals: [{ id: `p${ids.indexOf(id) + 1}`, target: edge.to, x: p.cx, y: -p.cy, scale: p.r,
        rotation: (-(p.rot ?? 0) * 180 / Math.PI + (p.w === -1 ? 180 : 0)) % 360, mirror: p.w === -1, swap: false, color: 'gold', feedback: edge.feedback }] }
  }) }
}

/** Called only by the persisted design event. Purchasing, previewing, ticking
 * and loading an ordinary save never open the next chapter. */
export function discoverInfinity(g: Game, id: string): boolean {
  if (g.state.infinity) return false
  const program = savedInfinityProgram(g, id)
  if (!program) return false
  const starter = newState()
  applyReset(g.state, g.stats, 'unity')
  for (const currency of Object.keys(g.state.res)) g.state.res[currency] = new Decimal(0)
  g.state.blueprint = starter.blueprint; g.state.ley = starter.ley
  g.state.automation = { ...g.state.automation, queue: [], supply: false }
  g.state.automationPhase = 0
  g.state.infinity = newInfinity(program, g.state.life.playTime, id)
  g.invalidate()
  return true
}

export function acknowledgeN0(g: Game): void {
  if (!g.state.infinity?.n0RitePending) return
  delete g.state.infinity.n0RitePending
  g.bus.emit('change', undefined)
}
