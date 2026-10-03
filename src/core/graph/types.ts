import { ELEMENTS, type ElementId } from '../sigil/types'
import Decimal from 'break_eternity.js'

export type FlowAmount = number | Decimal
/** Small channels keep the fast numeric path; extreme ratios retain Decimal. */
export const compact = (x: Decimal): FlowAmount => {
  const n = x.toNumber()
  return Number.isFinite(n) && (n !== 0 || x.eq(0)) ? n : x
}
export const plus = (a: FlowAmount, b: FlowAmount): FlowAmount => typeof a === 'number' && typeof b === 'number' && Number.isFinite(a + b) ? a + b : compact(new Decimal(a).add(b))
export const times = (a: FlowAmount, b: FlowAmount): FlowAmount => typeof a === 'number' && typeof b === 'number' && Number.isFinite(a * b) && (a * b !== 0 || a === 0 || b === 0) ? a * b : compact(new Decimal(a).mul(b))
export type Flow = Record<ElementId, FlowAmount>
export const zeroFlow = (): Flow => Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Flow
export const flowTotal = (f: Flow): FlowAmount => ELEMENTS.reduce<FlowAmount>((a, e) => plus(a, f[e] ?? 0), 0)
export const addFlow = (a: Flow, b: Flow): Flow => Object.fromEntries(ELEMENTS.map(e => [e, plus(a[e] ?? 0, b[e] ?? 0)])) as Flow
export const scaleFlow = (a: Flow, s: FlowAmount): Flow => Object.fromEntries(ELEMENTS.map(e => [e, times(a[e] ?? 0, s)])) as Flow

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
  produce: Record<string, FlowAmount>
  /** Extra per-node info for the UI (utilisation, rates …). */
  info: Record<string, FlowAmount>
}
