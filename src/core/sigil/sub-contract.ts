import { cloneDoc, resolveDoc } from './ops'
import { rotationalOrder } from './symmetry'
import type { AnalyzeContext, SigilDoc } from './types'
import { R } from '../registry'
import { angleNear, TAU } from '../math/vec'

/** Intern exact, normalized document contents bottom-up; IDs are aliases, not geometry. */
export function designIdentities(docs: Record<string, { doc: SigilDoc }>) {
  const keys = new Map<string, string>(), pool = new Map<string, string>(), active = new Set<string>()
  const visit = (id: string): string => {
    if (keys.has(id)) return keys.get(id)!
    if (active.has(id)) return `cycle:${id}`
    const d = docs[id]?.doc
    if (!d) return `missing:${id}`
    active.add(id)
    const parts = resolveDoc(cloneDoc(d)).shapes.filter(s => !s.guide).map(s => {
      const p: Record<string, number | string> = { ...s.p }
      if (s.prim === 'sub') p.did = visit(`d${p.did}`)
      const n = s.prim === 'sub' ? symmetry(s.p.did)
        : ({ tri: 3, square: 4, pent: 5, hex: 6 } as Record<string, number>)[s.prim] ?? (s.prim === 'star' ? Number(p.n) : 1)
      if (typeof p.rot === 'number') {
        const period = Math.PI * 2 / n
        p.rot = Math.round((((p.rot % period) + period) % period) * 1e9) / 1e9
      }
      return JSON.stringify([s.prim, Object.keys(p).sort().map(k => [k, p[k]])])
    }).sort()
    const signature = JSON.stringify([...new Set(parts)])
    let token = pool.get(signature)
    if (!token) { token = `g${pool.size}`; pool.set(signature, token) }
    active.delete(id); keys.set(id, token)
    return token
  }
  const orders = new Map<number, number>()
  const finding = new Set<number>()
  const symmetry = (did: number): number => {
    if (orders.has(did)) return orders.get(did)!
    if (finding.has(did)) return 1
    finding.add(did)
    const doc = docs[`d${did}`]?.doc
    const n = !doc ? 1 : rotationalOrder(resolveDoc(cloneDoc(doc)).shapes.filter(s => !s.guide), 24, (prim, a, b, tol) => {
      const def = R.primitives.must(prim)
      if (prim !== 'sub') return def.same(a, b, tol)
      return visit(`d${a.did}`) === visit(`d${b.did}`)
        && def.same({ ...a, did: 0, rot: 0 }, { ...b, did: 0, rot: 0 }, tol)
        && angleNear(a.rot ?? 0, b.rot ?? 0, TAU / symmetry(a.did), tol)
    })
    finding.delete(did)
    orders.set(did, n)
    return n
  }
  for (const id of Object.keys(docs)) visit(id)
  return Object.assign((did: number) => visit(`d${did}`), { symmetry })
}

/** Preserve original shape IDs/merged diagnostics while making content aliases compare equal. */
export function canonicalSubDoc(doc: SigilDoc, ctx: AnalyzeContext): SigilDoc {
  if (!ctx.subIdentity) return doc
  const aliases = new Map<string, number>()
  return { ...doc, shapes: doc.shapes.map(s => {
    if (s.prim !== 'sub') return s
    const key = ctx.subIdentity!(s.p.did)
    const did = aliases.get(key) ?? s.p.did
    if (!s.guide) aliases.set(key, did)
    const period = Math.PI * 2 / (ctx.subSymmetry?.(s.p.did) ?? 1)
    const rot = Math.round(((((s.p.rot ?? 0) % period) + period) % period) * 1e9) / 1e9
    return did === s.p.did && rot === s.p.rot ? s : { ...s, p: { ...s.p, did, rot } }
  }) }
}

/** Identity below the reference; continuous compression above it, always ≤ input. */
export const compressSubQuality = (q: number, reference: number) =>
  q <= reference ? q : reference * (1 + Math.log(q / reference))
