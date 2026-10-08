import type { AnalyzeContext, ShapeDef, SigilDoc } from './types'
import { analyze } from './analyze'

export interface BoundaryProof { valid: boolean; cycle: string[]; reason?: 'missing' | 'branching' | 'outside' | 'notContracting' | 'empty' }

/** Every strongly connected component is checked, including alternate mutual return paths.
 * Its single recurring edge per member defines a countable cycle. Preview depth is irrelevant. */
export function proveCountable(root: string, library: Record<string, { doc: SigilDoc; unresolved?: boolean }>, ctx: AnalyzeContext): BoundaryProof {
  const graph = new Map<string, ShapeDef[]>(), pending = [root]
  let outside = false
  while (pending.length) {
    const id = pending.pop()!
    if (graph.has(id)) continue
    const saved = library[id]
    if (!saved || saved.unresolved) return { valid: false, cycle: [], reason: 'missing' }
    const edges = saved.doc.shapes.filter(s => !s.guide && s.prim === 'sub').filter(s => {
      const inside = s.p.r > 0 && Math.hypot(s.p.cx, s.p.cy) + s.p.r <= 1 + 1e-9
      outside ||= !inside
      return inside
    })
    graph.set(id, edges); pending.push(...edges.map(s => `d${s.p.did}`))
  }
  const index = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], onStack = new Set<string>(), cycles: string[][] = []
  const visit = (id: string) => {
    const n = index.size
    index.set(id, n); low.set(id, n); stack.push(id); onStack.add(id)
    for (const edge of graph.get(id)!) {
      const child = `d${edge.p.did}`
      if (!index.has(child)) { visit(child); low.set(id, Math.min(low.get(id)!, low.get(child)!)) }
      else if (onStack.has(child)) low.set(id, Math.min(low.get(id)!, index.get(child)!))
    }
    if (low.get(id) !== index.get(id)) return
    const component: string[] = []
    let child: string
    do { child = stack.pop()!; onStack.delete(child); component.push(child) } while (child !== id)
    if (component.length > 1 || graph.get(id)!.some(s => `d${s.p.did}` === id)) cycles.push(component)
  }
  visit(root)
  if (!cycles.length) return { valid: false, cycle: [], ...(outside ? { reason: 'outside' } : {}) }
  let witness: string[] | undefined
  for (const cycle of cycles) {
    const members = new Set(cycle)
    const fail = (reason: NonNullable<BoundaryProof['reason']>) => ({ valid: false, cycle, reason })
    let logShrink = 0, productive = false
    for (const id of cycle) {
      const recurrent = graph.get(id)!.filter(s => members.has(`d${s.p.did}`))
      if (recurrent.length !== 1) return fail('branching')
      const edge = recurrent[0]
      if (!(edge.p.r > 0) || Math.hypot(edge.p.cx, edge.p.cy) + edge.p.r > 1 + 1e-9) return fail('outside')
      logShrink += Math.log(edge.p.r)
      const doc = library[id].doc
      const local = analyze({ ...doc, shapes: doc.shapes.filter(s => s.prim !== 'sub') },
        { ...ctx, sub: undefined, family: undefined }, { namedFilter: () => false })
      productive ||= local.cores.some(c => c.value > 0)
    }
    if (!(logShrink < 0)) return fail('notContracting')
    if (productive) witness ??= cycle
  }
  return witness ? { valid: true, cycle: witness } : { valid: false, cycle: cycles[0], reason: 'empty' }
}
