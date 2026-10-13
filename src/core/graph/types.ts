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
/** Runtime-only provenance. Symbols never become resource keys or save data. */
export const FLOW_DEPTHS: unique symbol = Symbol('amplifier depths')
export type Flow = Record<ElementId, FlowAmount> & { [FLOW_DEPTHS]?: Map<number, Flow> }
export const zeroFlow = (): Flow => Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Flow
export const flowTotal = (f: Flow): FlowAmount => ELEMENTS.reduce<FlowAmount>((a, e) => plus(a, f[e] ?? 0), 0)
const rawAdd = (a: Flow, b: Flow): Flow => Object.fromEntries(ELEMENTS.map(e => [e, plus(a[e] ?? 0, b[e] ?? 0)])) as Flow
const rawScale = (a: Flow, s: FlowAmount): Flow => Object.fromEntries(ELEMENTS.map(e => [e, times(a[e] ?? 0, s)])) as Flow
export const flowDepths = (f: Flow): Map<number, Flow> => f[FLOW_DEPTHS] ?? new Map([[0, f]])
const positive = (f: Flow) => ELEMENTS.some(e => typeof f[e] === 'number' ? f[e] > 0 : (f[e] as Decimal).gt(0))
export function layeredFlow(layers: Map<number, Flow>): Flow {
  const kept = new Map([...layers].filter(([, f]) => positive(f)))
  const out = [...kept.values()].reduce(rawAdd, zeroFlow())
  if ([...kept.keys()].some(n => n > 0)) out[FLOW_DEPTHS] = kept
  return out
}
export function addFlow(a: Flow, b: Flow): Flow {
  if (!a[FLOW_DEPTHS] && !b[FLOW_DEPTHS]) return rawAdd(a, b)
  const layers = new Map(flowDepths(a))
  for (const [n, f] of flowDepths(b)) layers.set(n, rawAdd(layers.get(n) ?? zeroFlow(), f))
  return layeredFlow(layers)
}
export function scaleFlow(a: Flow, s: FlowAmount): Flow {
  return a[FLOW_DEPTHS] ? layeredFlow(new Map([...flowDepths(a)].map(([n, f]) => [n, rawScale(f, s)]))) : rawScale(a, s)
}
export function elementFlow(f: Flow, element: ElementId): Flow {
  const pick = (a: Flow): Flow => ({ ...zeroFlow(), [element]: a[element] })
  return f[FLOW_DEPTHS] ? layeredFlow(new Map([...flowDepths(f)].map(([n, a]) => [n, pick(a)]))) : pick(f)
}

/** Logarithmic gain retained by the next stage of this resource's own history. */
export function amplifierChainWeight(usedDepth: number, efficiency: number, fullDepth: number): number {
  const retention = Number.isFinite(efficiency) ? Math.max(0, Math.min(1, efficiency)) : 1
  return retention ** Math.max(0, usedDepth + 1 - Math.max(1, fullDepth))
}

/** Amplify the eligible pool once, sharing its real capacity across all depths.
 * Attenuation applies to the resulting gain, so mixing does not create separate
 * capacity budgets. Every layer keeps its own spent-stage history. */
export function amplifyFlow(input: Flow, limit: number, apply: (eligible: Flow) => Flow,
  attenuation?: { efficiency: number; fullDepth: number }): { flow: Flow; eligible: Flow; blocked: Flow; depth: number } {
  const allowed = new Map<number, Flow>(), passed = new Map<number, Flow>()
  for (const [n, f] of flowDepths(input)) (n < limit ? allowed : passed).set(n, f)
  const eligible = [...allowed.values()].reduce(rawAdd, zeroFlow())
  const blocked = [...passed.values()].reduce(rawAdd, zeroFlow())
  const amplified = apply(eligible)
  for (const [n, f] of allowed) {
    const weight = attenuation ? amplifierChainWeight(n, attenuation.efficiency, attenuation.fullDepth) : 1
    const out = Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(eligible[e]).gt(0)
      ? compact(new Decimal(f[e]).mul(new Decimal(amplified[e]).div(eligible[e]).pow(weight))) : 0])) as Flow
    passed.set(n + 1, rawAdd(passed.get(n + 1) ?? zeroFlow(), out))
  }
  return { flow: layeredFlow(passed), eligible, blocked, depth: Math.max(1, ...[...flowDepths(input)].filter(([, f]) => positive(f)).map(([n]) => n + 1)) }
}

/** Pair consumed materials from shallow to deep; the product inherits the deeper
 * ingredient. Remaining inputs keep their own histories, including mixed ports. */
export function fuseFlow(input: Flow, a: ElementId, b: ElementId, product: ElementId, multiplier: Decimal): Flow {
  const used = Decimal.min(input[a], input[b])
  if (!used.gt(0)) return input
  const fa = used.div(input[a]), fb = used.div(input[b]), out = new Map<number, Flow>()
  let ca = new Decimal(0), cb = new Decimal(0), paired = new Decimal(0)
  for (const [n, f] of [...flowDepths(input)].sort(([x], [y]) => x - y)) {
    const ua = new Decimal(f[a]).mul(fa), ub = new Decimal(f[b]).mul(fb)
    ca = ca.add(ua); cb = cb.add(ub)
    const next = Decimal.min(ca, cb), made = next.sub(paired).max(0).mul(multiplier)
    out.set(n, { ...f, [a]: compact(new Decimal(f[a]).sub(ua).max(0)),
      [b]: compact(new Decimal(f[b]).sub(ub).max(0)), [product]: plus(f[product], compact(made)) })
    paired = next
  }
  return layeredFlow(out)
}

/** General stoichiometric fusion, preserving the deepest consumed amplifier history. */
export function fuseRecipeFlow(input:Flow,ingredients:{element:ElementId;amount:number}[],product:ElementId,multiplier:Decimal):Flow {
  if(ingredients.length<2||new Set(ingredients.map(i=>i.element)).size!==ingredients.length||ingredients.some(i=>!(i.amount>0)||i.element===product))return input
  const used=ingredients.reduce((n,i)=>Decimal.min(n,new Decimal(input[i.element]).div(i.amount)),new Decimal(Infinity))
  if(!used.gt(0))return input
  const remaining=ingredients.map(i=>used.mul(i.amount)),cumulative=ingredients.map(()=>new Decimal(0))
  let paired=new Decimal(0);const out=new Map<number,Flow>()
  for(const [n,f] of [...flowDepths(input)].sort(([a],[b])=>a-b)) {
    const row={...f}
    ingredients.forEach((i,j)=>{const taken=Decimal.min(f[i.element],remaining[j]);remaining[j]=remaining[j].sub(taken).max(0);cumulative[j]=cumulative[j].add(taken.div(i.amount));row[i.element]=compact(new Decimal(f[i.element]).sub(taken).max(0))})
    const next=cumulative.reduce((a,b)=>Decimal.min(a,b)),made=next.sub(paired).max(0).mul(multiplier)
    row[product]=plus(f[product],compact(made));out.set(n,row);paired=next
  }
  return layeredFlow(out)
}

export interface BPNode {
  id: string
  type: string
  x: number
  y: number
  /** Sigil instance, or the saved processing drawing used by an ink device. */
  design?: string
  /** Node-specific settings, e.g. splitter ratios.
   * Sigil cfg.disabled = 1 switches off generation; ignored for amplifiers.
   * Missing / 0 keeps the legacy enabled state. */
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
