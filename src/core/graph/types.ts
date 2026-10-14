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
/** Runtime provenance, in the same units as its containing flow. Never a wallet or save field. */
export const FLOW_INTERNAL: unique symbol = Symbol('world internal flow')
export type Flow = Record<ElementId, FlowAmount> & { [FLOW_DEPTHS]?: Map<number, Flow>; [FLOW_INTERNAL]?: Flow }
export const zeroFlow = (): Flow => Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Flow
export const internalFlow = (flow: Flow): Flow => flow[FLOW_INTERNAL] ?? zeroFlow()
export function withInternal(flow: Flow, internal: Flow): Flow {
  const owned = Object.fromEntries(ELEMENTS.map(e => [e, compact(Decimal.min(flow[e], internal[e]).max(0))])) as Flow
  const out = { ...flow }; delete out[FLOW_INTERNAL]
  if (ELEMENTS.some(e => new Decimal(owned[e]).gt(0))) out[FLOW_INTERNAL] = owned
  return out
}
export function markInternal(flow: Flow): Flow {
  const out = withInternal(flow, flow)
  if (flow[FLOW_DEPTHS]) out[FLOW_DEPTHS] = new Map([...flow[FLOW_DEPTHS]!].map(([n, f]) => [n, markInternal(f)]))
  return out
}
export const flowTotal = (f: Flow): FlowAmount => ELEMENTS.reduce<FlowAmount>((a, e) => plus(a, f[e] ?? 0), 0)
const rawAdd = (a: Flow, b: Flow): Flow => {
  const out = Object.fromEntries(ELEMENTS.map(e => [e, plus(a[e] ?? 0, b[e] ?? 0)])) as Flow
  return a[FLOW_INTERNAL] || b[FLOW_INTERNAL] ? withInternal(out, rawAdd(internalFlow(a), internalFlow(b))) : out
}
const rawScale = (a: Flow, s: FlowAmount): Flow => {
  const out = Object.fromEntries(ELEMENTS.map(e => [e, times(a[e] ?? 0, s)])) as Flow
  return a[FLOW_INTERNAL] ? withInternal(out, rawScale(internalFlow(a), s)) : out
}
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
  const pick = (a: Flow): Flow => a[FLOW_INTERNAL] ? withInternal({ ...zeroFlow(), [element]: a[element] }, { ...zeroFlow(), [element]: internalFlow(a)[element] }) : ({ ...zeroFlow(), [element]: a[element] })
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
    const owned = f[FLOW_INTERNAL] ? withInternal(out, Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(f[e]).gt(0)
      ? compact(new Decimal(internalFlow(f)[e]).mul(out[e]).div(f[e])) : 0])) as Flow) : out
    passed.set(n + 1, rawAdd(passed.get(n + 1) ?? zeroFlow(), owned))
  }
  return { flow: layeredFlow(passed), eligible, blocked, depth: Math.max(1, ...[...flowDepths(input)].filter(([, f]) => positive(f)).map(([n]) => n + 1)) }
}

/** Pair consumed materials from shallow to deep; the product inherits the deeper
 * ingredient. Remaining inputs keep their own histories, including mixed ports. */
export function fuseFlow(input: Flow, a: ElementId, b: ElementId, product: ElementId, multiplier: Decimal): Flow {
  const used = Decimal.min(input[a], input[b])
  if (!used.gt(0)) return input
  const fa = used.div(input[a]), fb = used.div(input[b]), out = new Map<number, Flow>()
  let ca = new Decimal(0), cb = new Decimal(0), paired = new Decimal(0), ia = new Decimal(0), ib = new Decimal(0), ip = new Decimal(0)
  for (const [n, f] of [...flowDepths(input)].sort(([x], [y]) => x - y)) {
    const ua = new Decimal(f[a]).mul(fa), ub = new Decimal(f[b]).mul(fb)
    ca = ca.add(ua); cb = cb.add(ub)
    const next = Decimal.min(ca, cb), made = next.sub(paired).max(0).mul(multiplier)
    let row: Flow = { ...f, [a]: compact(new Decimal(f[a]).sub(ua).max(0)),
      [b]: compact(new Decimal(f[b]).sub(ub).max(0)), [product]: plus(f[product], compact(made)) }
    if (input[FLOW_INTERNAL]) {
      const fi = internalFlow(f), ta = Decimal.min(fi[a], ua), tb = Decimal.min(fi[b], ub)
      ia = ia.add(ta); ib = ib.add(tb); const ni = Decimal.min(ia, ib)
      row = withInternal(row, { ...fi, [a]: compact(new Decimal(fi[a]).sub(ta)), [b]: compact(new Decimal(fi[b]).sub(tb)),
        [product]: plus(fi[product], compact(Decimal.min(made, ni.sub(ip).max(0).mul(multiplier)))) }); ip = ni
    }
    out.set(n, row)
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
  const internalCumulative=ingredients.map(()=>new Decimal(0))
  let paired=new Decimal(0),internalPaired=new Decimal(0);const out=new Map<number,Flow>()
  for(const [n,f] of [...flowDepths(input)].sort(([a],[b])=>a-b)) {
    let row={...f};const owned={...internalFlow(f)}
    ingredients.forEach((i,j)=>{const taken=Decimal.min(f[i.element],remaining[j]),it=Decimal.min(owned[i.element],taken);remaining[j]=remaining[j].sub(taken).max(0);cumulative[j]=cumulative[j].add(taken.div(i.amount));row[i.element]=compact(new Decimal(f[i.element]).sub(taken).max(0));internalCumulative[j]=internalCumulative[j].add(it.div(i.amount));owned[i.element]=compact(new Decimal(owned[i.element]).sub(it).max(0))})
    const next=cumulative.reduce((a,b)=>Decimal.min(a,b)),made=next.sub(paired).max(0).mul(multiplier)
    const nextInternal=internalCumulative.reduce((a,b)=>Decimal.min(a,b))
    row[product]=plus(f[product],compact(made));owned[product]=plus(owned[product],compact(Decimal.min(made,nextInternal.sub(internalPaired).max(0).mul(multiplier))))
    if(input[FLOW_INTERNAL])row=withInternal(row,owned)
    out.set(n,row);paired=next;internalPaired=nextInternal
  }
  return layeredFlow(out)
}

/** Consume maintenance without synthesizing a product; unused and external channels retain their histories. */
export function consumeFlow(input: Flow, cost: Partial<Record<ElementId, FlowAmount>>, internalOnly = false): Flow {
  const left = Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(cost[e] ?? 0).max(0)])) as Record<ElementId, Decimal>
  const layers = new Map<number, Flow>()
  for (const [n, f] of [...flowDepths(input)].sort(([a], [b]) => a - b)) {
    let row = { ...f }; const owned = { ...internalFlow(f) }
    for (const e of ELEMENTS) {
      const take = Decimal.min(left[e], internalOnly ? owned[e] : f[e]), it = Decimal.min(owned[e], take)
      left[e] = left[e].sub(take); row[e] = compact(new Decimal(f[e]).sub(take).max(0)); owned[e] = compact(new Decimal(owned[e]).sub(it).max(0))
    }
    if (input[FLOW_INTERNAL]) row = withInternal(row, owned)
    layers.set(n, row)
  }
  return layeredFlow(layers)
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
