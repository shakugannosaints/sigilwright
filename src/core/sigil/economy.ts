import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { analyze } from './analyze'
import { subInfoFromAnalysis, contentKey } from './sub-contract'
import { analysisBytes } from './cache-weight'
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
type Documents = Record<string, { doc: SigilDoc }>
interface Program { docs: Documents; references: Map<string, { key: string; ids: Set<string> }> }
const empty = () => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)])) as SigilEconomy['output']

/** Resolved diagnostic callbacks retain only this body's children. Keeping the
 * evaluation closures would pin a whole saved-library snapshot per draft. */
function retainedContext(ctx: AnalyzeContext, children: Map<number, Body | undefined>): AnalyzeContext {
  return { ...ctx, sub: did => {
    const child = children.get(did)
    return child ? subInfoFromAnalysis(child.analysis) : null
  }, subIdentity: did => children.get(did)?.identity ?? `missing:${did}`,
  subSymmetry: did => children.get(did)?.analysis.features.geometry?.order ?? 1 }
}

/** Source transport, local structure, outer field, outer inscription. The legacy
 * mode retains the already-earned per-layer field/inscription of older saves. */
export type SubCoupling = 'source' | 'structure' | 'field' | 'inscription' | 'legacy'
export interface SubTransfer { reference: number; power: number; coupling?: SubCoupling }
/** Continuous at Q with derivative 1; p=0 is the historic logarithm and p=1
 * is exact transfer. Apply to the whole vector once, preserving its shares. */
export function transferSub(total: Decimal, { reference, power }: SubTransfer): Decimal {
  const q = new Decimal(reference)
  if (total.lte(q) || power >= 1) return total
  const ratio = total.div(q)
  return q.mul(power <= 0 ? ratio.ln().add(1) : ratio.pow(power).sub(1).div(power).add(1)).min(total)
}

/** A bounded reference program. Each path spends its own edge budget; memoized
 * bodies preserve all parallel instances without expanding a tree of copies. */
export class EconomicSigils {
  private memo = new Map<string, Body>()
  private memoBytes = 0
  private identities = new Map<string, string>()
  private identityBytes = 0
  private nextIdentity = 0
  private docs: Documents
  constructor(docs: Documents, private ctx: AnalyzeContext,
    readonly depth: number, private cycles: boolean, private transfer: SubTransfer = { reference: 100, power: 1 }) {
    this.docs = {}; this.updateDocuments(docs)
  }

  /** Capture immutable document references, not mutable saved-design records.
   * Memo keys read exact reachable contents; unrelated edits stay warm. */
  updateDocuments(docs: Documents): void {
    this.docs = Object.fromEntries(Object.entries(docs).map(([id, saved]) => [id, { doc: saved.doc }]))
  }

  evaluate(id: string, draft?: SigilDoc): Body | undefined {
    const program: Program = { docs: draft ? { ...this.docs, [id]: { doc: draft } } : this.docs, references: new Map() }
    try { return this.body(id, this.depth, [], program) }
    finally {
      // Interned identities must live as long as the bodies using them. Evict
      // both atomically after a whole evaluation, never halfway through alias
      // recognition. Limits govern retention only, not a legal program's size.
      if (this.memo.size > 1024 || this.memoBytes + this.identityBytes > 32 * 1024 * 1024) {
        this.memo.clear(); this.identities.clear(); this.memoBytes = this.identityBytes = 0
      }
    }
  }

  private references(id: string, program: Program): { key: string; ids: Set<string> } {
    const cached = program.references.get(id)
    if (cached) return cached
    const ids = new Set<string>(), pending = [id]
    for (let i = 0; i < pending.length; i++) {
      const current = pending[i]
      if (ids.has(current)) continue
      ids.add(current)
      // Includes guide references conservatively: canonicalisation may inspect
      // them even though they cannot produce energy.
      for (const s of program.docs[current]?.doc.shapes ?? []) if (s.prim === 'sub') pending.push(`d${s.p.did}`)
    }
    const key = JSON.stringify([...ids].sort().map(child => [child, program.docs[child]?.doc ?? null]))
    const result = { key, ids }; program.references.set(id, result); return result
  }

  private body(id: string, remaining: number, ancestors: string[], program: Program): Body | undefined {
    const saved = program.docs[id]
    if (!saved || !this.cycles && ancestors.includes(id)) return
    const refs = this.references(id, program)
    const key = JSON.stringify([id, remaining, this.cycles ? [] : ancestors.filter(parent => refs.ids.has(parent)), refs.key])
    const cached = this.memo.get(key)
    if (cached) { this.memo.delete(key); this.memo.set(key, cached); return cached }
    const children = new Map<number, Body | undefined>()
    const child = (did: number) => {
      if (!children.has(did)) children.set(did, remaining > 0 ? this.body(`d${did}`, remaining - 1, [...ancestors, id], program) : undefined)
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
    const coupling = this.transfer.coupling ?? 'legacy', outer = remaining === this.depth
    const field = coupling === 'legacy' || outer && (coupling === 'field' || coupling === 'inscription')
    const inscribed = coupling === 'legacy' || outer && coupling === 'inscription'
    const settle = (capacity: number) => {
      const output = empty(), imported = empty(), values = new Map<string, number>()
      const eta = a.load > capacity && a.load > 0 ? (capacity / a.load) ** 2 : 1
      for (const c of a.cores) {
        if (c.core.kind === 'sub') {
          const info = child(c.core.sub!.did)
          if (!info) continue
          const structure = coupling === 'source' ? 1 : c.muls.reduce((v, m) => v * m.mul, 1)
          const factor = c.core.circumR ** 2 * context.tune('core.sub.eff', 1) * structure * (field ? global : 1) * eta
          const scale = info.economy.total.gt(0) ? transferSub(info.economy.total, this.transfer).div(info.economy.total) : new Decimal(0)
          imported[c.core.element] = imported[c.core.element].add(info.economy.output[c.core.element].mul(scale).mul(factor))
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
      return { output, imported }
    }
    const raw = settle(context.capacity), delivered = a.ins ? settle(a.capacity) : raw
    const output = { ...delivered.output }, imported = { ...delivered.imported }
    if (a.ins) for (const house of a.ins.houses) {
      const target = R.houses.get(house.house)?.target
      if (house.applies && target?.kind === 'element') for (const e of target.elements) {
        output[e] = output[e].mul(house.eff)
        if (inscribed) imported[e] = imported[e].mul(house.eff)
      }
    }
    for (const e of ELEMENTS) output[e] = output[e].add(imported[e])
    const economy: SigilEconomy = { output, total: ELEMENTS.reduce((v, e) => v.add(output[e]), new Decimal(0)),
      geometricFour: ELEMENTS.filter(e => e !== 'aether').reduce((v, e) => v.add(raw.output[e]).add(raw.imported[e]), new Decimal(0)) }
    const signature = contentKey(doc, did => child(did)?.identity ?? `missing:${did}`,
      did => child(did)?.analysis.features.geometry?.order ?? 1)
    let identity = this.identities.get(signature)
    if (!identity) {
      identity = `economic:${this.nextIdentity++}`; this.identities.set(signature, identity)
      this.identityBytes += signature.length * 2 + 64
    }
    const result = { analysis: a, economy, identity }
    a.features.ctx = retainedContext(context, children)
    this.memo.set(key, result)
    this.memoBytes += key.length * 2 + analysisBytes(a) + 512
    return result
  }
}
