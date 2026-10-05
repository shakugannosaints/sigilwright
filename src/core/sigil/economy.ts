import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { analyze } from './analyze'
import { subInfoFromAnalysis, contentKey } from './sub-contract'
import { ELEMENTS, type AnalyzeContext, type ElementId, type SigilAnalysis, type SigilDoc, type SubInfo } from './types'

/** Separate from numeric geometry and its fixed quality/certification benchmarks. */
export interface SigilEconomy {
  output: Record<ElementId, Decimal>
  geometricFour: Decimal
  total: Decimal
}
export type ProductionShape = Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour' | 'm' | 'T'> & {
  quality: number
  economy?: SigilEconomy
}
interface Body { analysis: SigilAnalysis; economy: SigilEconomy; identity: string }
const empty = () => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)])) as SigilEconomy['output']

/** A bounded reference program. Each path spends its own edge budget; memoized
 * bodies preserve all parallel instances without expanding a tree of copies. */
export class EconomicSigils {
  private memo = new Map<string, Body>()
  private identities = new Map<string, string>()
  constructor(private docs: Record<string, { doc: SigilDoc }>, private ctx: AnalyzeContext,
    readonly depth: number, private cycles: boolean) {}

  evaluate(id: string): Body | undefined { return this.body(id, this.depth, []) }

  private body(id: string, remaining: number, ancestors: string[]): Body | undefined {
    const saved = this.docs[id]
    if (!saved || !this.cycles && ancestors.includes(id)) return
    const key = `${id}|${remaining}|${this.cycles ? '' : ancestors.join(',')}`
    const cached = this.memo.get(key)
    if (cached) return cached
    const children = new Map<number, Body | undefined>()
    const child = (did: number) => {
      if (!children.has(did)) children.set(did, remaining > 0 ? this.body(`d${did}`, remaining - 1, [...ancestors, id]) : undefined)
      return children.get(did)
    }
    const sub = (did: number): SubInfo | null => {
      const body = child(did)
      return body ? subInfoFromAnalysis(body.analysis) : null
    }
    // A truncated reference still has a drawn ring but cannot import energy or
    // further geometry. This also gives a finite, ID-independent leaf identity.
    const doc: SigilDoc = remaining === 0 ? { ...saved.doc, shapes: saved.doc.shapes.map(s => s.prim === 'sub'
      ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r }, bind: undefined } : s) } : saved.doc
    const context: AnalyzeContext = { ...this.ctx, localSubLoad: true, sub,
      subIdentity: did => child(did)?.identity ?? `missing:${did}`,
      subSymmetry: did => child(did)?.analysis.features.geometry?.order ?? 1 }
    const a = analyze(doc, context, { namedFilter: () => false })
    const global = a.factors?.global ?? 1
    const settle = (capacity: number) => {
      const output = empty(), values = new Map<string, number>()
      const eta = a.load > capacity && a.load > 0 ? (capacity / a.load) ** 2 : 1
      for (const c of a.cores) {
        if (c.core.kind === 'sub') {
          const info = child(c.core.sub!.did)
          if (!info) continue
          const factor = c.muls.reduce((v, m) => v * m.mul, c.core.circumR ** 2 * context.tune('core.sub.eff', 1)) * global * eta
          output[c.core.element] = output[c.core.element].add(info.economy.output[c.core.element].mul(factor))
        } else {
          const value = c.value * global * eta
          values.set(c.core.id, value)
          output[c.core.element] = output[c.core.element].add(value)
        }
      }
      // The current derive rules operate on local geometric cores only; child
      // derived elements arrive through their full Decimal vector above.
      for (const rule of R.rules.all()) if (rule.phase === 'derive' && (rule.tier ?? 1) <= (context.wardTier ?? 1)
        && context.ruleState(rule.id) === 'mastered') {
        for (const hit of rule.derive?.(a.features, context, values) ?? [])
          for (const [e, value] of Object.entries(hit.produce ?? {})) output[e as ElementId] = output[e as ElementId].add(value ?? 0)
      }
      return output
    }
    const raw = settle(context.capacity), output = a.ins ? settle(a.capacity) : raw
    if (a.ins) for (const house of a.ins.houses) {
      const target = R.houses.get(house.house)?.target
      if (house.applies && target?.kind === 'element') for (const e of target.elements) output[e] = output[e].mul(house.eff)
    }
    const economy: SigilEconomy = { output, total: ELEMENTS.reduce((v, e) => v.add(output[e]), new Decimal(0)),
      geometricFour: ELEMENTS.filter(e => e !== 'aether').reduce((v, e) => v.add(raw[e]), new Decimal(0)) }
    const signature = contentKey(doc, did => child(did)?.identity ?? `missing:${did}`,
      did => child(did)?.analysis.features.geometry?.order ?? 1)
    let identity = this.identities.get(signature)
    if (!identity) { identity = `economic:${this.identities.size}`; this.identities.set(signature, identity) }
    const result = { analysis: a, economy, identity }
    this.memo.set(key, result)
    return result
  }
}
