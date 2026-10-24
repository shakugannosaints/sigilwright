import type { NodeEnv, NodeTypeDef } from '../economy/types'
import { addFlow, plus, zeroFlow, type FlowAmount, type BPLink, type BPNode, type Blueprint, type Flow, type NodeSolveResult, type PortDef } from './types'

export interface NodeFlow extends NodeSolveResult {
  input: Record<string, Flow>
  ports: PortDef[]
  active: boolean
}

export interface FlowSolution {
  nodes: Map<string, NodeFlow>
  links: Map<string, Flow>
  /** Resource production per second, including stored (unconnected) element outputs. */
  produce: Record<string, FlowAmount>
  /** Element flow per second stored from unconnected outputs. */
  stored: Flow
}

export interface SolveOptions {
  type(id: string): NodeTypeDef | undefined
  env(node: BPNode): NodeEnv
  /** Whether a node is active (e.g. slot limits). */
  active(node: BPNode): boolean
}

/** Topological order; nodes on cycles are omitted. */
export function topoOrder(bp: Blueprint): BPNode[] {
  const indeg = new Map<string, number>()
  const successors = new Map<string, string[]>()
  for (const n of bp.nodes) indeg.set(n.id, 0)
  for (const l of bp.links) if (indeg.has(l.to) && indeg.has(l.from)) {
    indeg.set(l.to, (indeg.get(l.to) ?? 0) + 1)
    const targets = successors.get(l.from) ?? []
    targets.push(l.to)
    successors.set(l.from, targets)
  }
  const q = bp.nodes.filter(n => indeg.get(n.id) === 0)
  const out: BPNode[] = []
  const byId = new Map(bp.nodes.map(n => [n.id, n]))
  for (let head = 0; head < q.length; head++) {
    const n = q[head]
    out.push(n)
    for (const target of successors.get(n.id) ?? []) {
      const d = (indeg.get(target) ?? 0) - 1
      indeg.set(target, d)
      if (d === 0) { const t = byId.get(target); if (t) q.push(t) }
    }
  }
  return out
}

/** True if adding from → to would create a cycle. */
export function wouldCycle(bp: Blueprint, from: string, to: string): boolean {
  if (from === to) return true
  const successors = new Map<string, string[]>()
  for (const link of bp.links) {
    const targets = successors.get(link.from) ?? []
    targets.push(link.to)
    successors.set(link.from, targets)
  }
  const stack = [to]
  const seen = new Set<string>()
  while (stack.length) {
    const cur = stack.pop()!
    if (cur === from) return true
    if (seen.has(cur)) continue
    seen.add(cur)
    for (const target of successors.get(cur) ?? []) stack.push(target)
  }
  return false
}

export function solveBlueprint(bp: Blueprint, opt: SolveOptions): FlowSolution {
  const nodes = new Map<string, NodeFlow>()
  const links = new Map<string, Flow>()
  const produce: Record<string, FlowAmount> = {}
  let stored = zeroFlow()
  const inLinks = new Map<string, BPLink[]>()
  const outLinks = new Map<string, BPLink[]>()
  for (const l of bp.links) {
    ;(inLinks.get(l.to) ?? inLinks.set(l.to, []).get(l.to)!).push(l)
    ;(outLinks.get(l.from) ?? outLinks.set(l.from, []).get(l.from)!).push(l)
  }
  for (const node of topoOrder(bp)) {
    const type = opt.type(node.type)
    if (!type) continue
    const env = opt.env(node)
    const ports = type.ports(node, env)
    const input: Record<string, Flow> = {}
    for (const p of ports) if (p.dir === 'in') input[p.id] = zeroFlow()
    for (const l of inLinks.get(node.id) ?? []) {
      const f = links.get(l.id)
      if (f && input[l.toPort]) input[l.toPort] = addFlow(input[l.toPort], f)
    }
    const active = opt.active(node)
    const res: NodeSolveResult = active ? type.solve(node, input, env) : { out: {}, produce: {}, info: {} }
    nodes.set(node.id, { ...res, input, ports, active })
    for (const [k, v] of Object.entries(res.produce)) produce[k] = plus(produce[k] ?? 0, v)
    const outs = outLinks.get(node.id) ?? []
    for (const p of ports) {
      if (p.dir !== 'out') continue
      const f = res.out[p.id] ?? zeroFlow()
      const l = outs.find(x => x.fromPort === p.id)
      if (l) links.set(l.id, f)
      else stored = addFlow(stored, f)
    }
  }
  for (const [e, v] of Object.entries(stored)) produce[e] = plus(produce[e] ?? 0, v)
  return { nodes, links, produce, stored }
}
