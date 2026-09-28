import type { ElementId } from '../sigil/types'

export type Flow = Record<ElementId, number>
export const zeroFlow = (): Flow => ({ fire: 0, earth: 0, water: 0, wind: 0 })
export const flowTotal = (f: Flow): number => f.fire + f.earth + f.water + f.wind
export const addFlow = (a: Flow, b: Flow): Flow => ({ fire: a.fire + b.fire, earth: a.earth + b.earth, water: a.water + b.water, wind: a.wind + b.wind })
export const scaleFlow = (a: Flow, s: number): Flow => ({ fire: a.fire * s, earth: a.earth * s, water: a.water * s, wind: a.wind * s })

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
