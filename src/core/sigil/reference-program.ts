import { analysisBytes } from './cache-weight'
import { subInfoFromAnalysis } from './sub-contract'
import type { AnalyzeContext, SigilAnalysis, SigilDoc } from './types'
import { isFamilyShape } from './family'

export type ReferenceDocuments = Record<string, { doc: SigilDoc }>
export interface ReferenceBody { analysis: SigilAnalysis; identity: string }
export interface ReferenceStep { id: string; remaining: number; source: SigilDoc }
interface Program { docs: ReferenceDocuments; references: Map<string, { key: string; ids: Set<string> }> }

/** Context callbacks retain a resolved child DAG, never a whole draft program. */
export function resolvedContext<B extends ReferenceBody>(ctx: AnalyzeContext, children: Map<number, B | undefined>): AnalyzeContext {
  return { ...ctx, sub: did => {
    const child = children.get(did)
    return child ? subInfoFromAnalysis(child.analysis) : null
  }, ...(ctx.localSubLoad ? { subLoad: (did: number) => children.get(did)?.analysis.load ?? 0 } : {}),
  subIdentity: did => children.get(did)?.identity ?? `missing:${did}`,
  subSymmetry: did => children.get(did)?.analysis.features.geometry?.order ?? 1 }
}

/** Shared finite-reference semantics for geometry and economic settlement.
 * Each edge consumes one level. Parallel placements share bodies; authorized
 * cycles terminate at a local-only leaf instead of unfolding a tree of copies. */
export class ReferenceProgram<B extends ReferenceBody> {
  private docs: ReferenceDocuments = {}
  private memo = new Map<string, B>()
  private memoBytes = 0
  private identities = new Map<string, string>()
  private identityBytes = 0
  private nextIdentity = 0
  constructor(docs: ReferenceDocuments, readonly depth: number, private cycles: boolean,
    private build: (doc: SigilDoc, child: (did: number) => B | undefined, children: Map<number, B | undefined>, outer: boolean, step: ReferenceStep) => B) {
    this.updateDocuments(docs)
  }
  updateDocuments(docs: ReferenceDocuments): void {
    this.docs = Object.fromEntries(Object.entries(docs).map(([id, saved]) => [id, { doc: saved.doc }]))
  }
  intern(signature: string): string {
    let identity = this.identities.get(signature)
    if (!identity) {
      identity = `reference:${this.nextIdentity++}`; this.identities.set(signature, identity)
      this.identityBytes += signature.length * 2 + 64
    }
    return identity
  }
  /** Caller verifies equal immutable analysis contexts. Exact content keys
   * protect reuse across save replacements and drafts with equal revisions. */
  reuse(previous: ReferenceProgram<B>): void {
    if (this.depth !== previous.depth || this.cycles !== previous.cycles) return
    this.memo = new Map(previous.memo); this.memoBytes = previous.memoBytes
    this.identities = new Map(previous.identities); this.identityBytes = previous.identityBytes
    this.nextIdentity = previous.nextIdentity
  }
  evaluate(id: string, draft?: SigilDoc, remaining = this.depth, ancestors: string[] = []): B | undefined {
    if (remaining < 0) return
    const program: Program = { docs: draft ? { ...this.docs, [id]: { doc: draft } } : this.docs, references: new Map() }
    try { return this.body(id, remaining, ancestors, program) }
    finally { this.trim() }
  }
  /** Resolve siblings as one transaction: interned identities must remain
   * comparable even if their combined working set exceeds the cache budget. */
  resolveChildren(id: string, doc: SigilDoc): Map<number, B | undefined> {
    const children = new Map<number, B | undefined>()
    const program: Program = { docs: { ...this.docs, [id]: { doc } }, references: new Map() }
    try {
      for (const s of doc.shapes) if (s.prim === 'sub' && !children.has(s.p.did))
        children.set(s.p.did, this.depth > 0 ? this.body(`d${s.p.did}`, this.depth - 1, [id], program) : undefined)
      return children
    } finally { this.trim() }
  }
  private trim(): void {
    // Keep bodies and their interned identities for the same lifetime. Never
    // evict halfway through an alias comparison; budgets limit retention only.
    if (this.memo.size > 1024 || this.memoBytes + this.identityBytes > 32 * 1024 * 1024) {
      this.memo.clear(); this.identities.clear(); this.memoBytes = this.identityBytes = 0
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
      for (const s of program.docs[current]?.doc.shapes ?? []) if (s.prim === 'sub' || isFamilyShape(s)) pending.push(`d${s.p.did}`)
    }
    const key = JSON.stringify([...ids].sort().map(child => [child, program.docs[child]?.doc ?? null]))
    const result = { key, ids }; program.references.set(id, result); return result
  }
  private body(id: string, remaining: number, ancestors: string[], program: Program): B | undefined {
    const saved = program.docs[id]
    if (!saved || !this.cycles && ancestors.includes(id)) return
    const refs = this.references(id, program)
    const key = JSON.stringify([id, remaining, this.cycles ? [] : ancestors.filter(parent => refs.ids.has(parent)), refs.key])
    const cached = this.memo.get(key)
    if (cached) { this.memo.delete(key); this.memo.set(key, cached); return cached }
    const children = new Map<number, B | undefined>()
    const child = (did: number) => {
      if (!children.has(did)) children.set(did, remaining > 0 ? this.body(`d${did}`, remaining - 1, [...ancestors, id], program) : undefined)
      return children.get(did)
    }
    const doc: SigilDoc = remaining === 0 ? { ...saved.doc, shapes: saved.doc.shapes.map(s => s.prim === 'sub'
      ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r }, bind: undefined } : s) } : saved.doc
    const result = this.build(doc, child, children, remaining === this.depth, { id, remaining, source: saved.doc })
    this.memo.set(key, result); this.memoBytes += key.length * 2 + analysisBytes(result.analysis) + 512
    return result
  }
}
