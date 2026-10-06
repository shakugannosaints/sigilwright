import { analyze } from './analyze'
import { contentKey, subInfoFromAnalysis } from './sub-contract'
import { ReferenceProgram, resolvedContext, type ReferenceBody, type ReferenceDocuments } from './reference-program'
import type { AnalyzeContext, SigilDoc } from './types'

/** Numeric geometry keeps its fixed-quality settlement while using exactly
 * the same finite body graph as Decimal economic delivery. */
export class ReferenceGeometry {
  private program: ReferenceProgram<ReferenceBody>
  constructor(docs: ReferenceDocuments, ctx: AnalyzeContext, readonly depth: number, cycles: boolean) {
    this.program = new ReferenceProgram(docs, depth, cycles, (doc, child, children, outer) => {
      const base = outer ? ctx : { ...ctx, ins: undefined,
        tune: (key: string, fallback: number) => key === 'core.sub.eff' ? 1 : ctx.tune(key, fallback) }
      const context: AnalyzeContext = { ...base,
        sub: did => { const body = child(did); return body ? subInfoFromAnalysis(body.analysis) : null },
        subIdentity: did => child(did)?.identity ?? `missing:${did}`,
        subSymmetry: did => child(did)?.analysis.features.geometry?.order ?? 1 }
      const analysis = analyze(doc, context, { namedFilter: () => false })
      const signature = contentKey(doc, did => child(did)?.identity ?? `missing:${did}`,
        did => child(did)?.analysis.features.geometry?.order ?? 1)
      analysis.features.ctx = resolvedContext(context, children)
      return { analysis, identity: this.program.intern(signature) }
    })
  }
  updateDocuments(docs: ReferenceDocuments): void { this.program.updateDocuments(docs) }
  reuse(previous: ReferenceGeometry): void { this.program.reuse(previous.program) }
  context(ctx: AnalyzeContext, doc: SigilDoc, id: string): AnalyzeContext {
    let children: Map<number, ReferenceBody | undefined> | undefined
    const child = (did: number) => {
      children ??= this.program.resolveChildren(id, doc)
      return children.get(did)
    }
    return { ...ctx,
      sub: did => { const body = child(did); return body ? subInfoFromAnalysis(body.analysis) : null },
      subIdentity: did => child(did)?.identity ?? `missing:${did}`,
      subSymmetry: did => child(did)?.analysis.features.geometry?.order ?? 1 }
  }
  evaluate(id: string, draft?: SigilDoc, remaining = this.depth, ancestors: string[] = []): ReferenceBody | undefined {
    return this.program.evaluate(id, draft, remaining, ancestors)
  }
}
