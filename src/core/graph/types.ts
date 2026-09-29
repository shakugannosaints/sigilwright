import { ELEMENTS, type ElementId } from '../sigil/types'

export type Flow = Record<ElementId, number>
export const zeroFlow = (): Flow => Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Flow
export const flowTotal = (f: Flow): number => ELEMENTS.reduce((a, e) => a + (f[e] ?? 0), 0)
export const addFlow = (a: Flow, b: Flow): Flow => Object.fromEntries(ELEMENTS.map(e => [e, (a[e] ?? 0) + (b[e] ?? 0)])) as Flow
export const scaleFlow = (a: Flow, s: number): Flow => Object.fromEntries(ELEMENTS.map(e => [e, (a[e] ?? 0) * s])) as Flow

export interface BPNode {
  id: string
  type: string
  x: number
  y: number
  /** Design instance (sigil nodes). */
  design?: string
  /** Node-specific settings, e.g. splitter ratios. */
  cfg?: Record<string, number>
}

export interface BPLink {
  id: string
  from: string
  fromPort: string
  to: string
  toPort: string
}

export interface Blueprint {
  nodes: BPNode[]
  links: BPLink[]
}

export interface PortDef {
  id: string
  dir: 'in' | 'out'
  /** Typed element output (generator ports). Untyped ports carry mixed element flows. */
  element?: ElementId
}

export interface NodeSolveResult {
  out: Record<string, Flow>
  /** Resource production per second (mana, insight …). */
  produce: Record<string, number>
  /** Extra per-node info for the UI (utilisation, rates …). */
  info: Record<string, number>
}
