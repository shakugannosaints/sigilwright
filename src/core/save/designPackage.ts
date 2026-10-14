import { R } from '../registry'
import type { Design } from '../economy/types'
import type { SigilDoc } from '../sigil/types'
import { cleanShapeName } from '../sigil/ops'
import { validDocumentPaint } from '../paint/profile'
import { validInkBands } from '../ink/pigment'
import { cleanInscription, importDesign, pack, unpack } from './save'
import { validateShapeParameters } from './validate'
import { finitePrimitive, retireInfinityDoc } from './retiredInfinity'
import { spatialDependencies } from '../spatial/ops'
import { validSpatialBody } from '../spatial/validate'
import { validDimensionReferences } from '../spatial/validate'
import { isSpatial } from '../spatial/types'

export interface DesignPackage {
  version: 1 | 2
  name: string
  kind: 'design' | 'folder'
  roots: number[]
  designs: { id: number; name: string; doc: SigilDoc }[]
}

/** Only references participate in dependency collection; geometry is never flattened. */
export function designDependencies(doc: SigilDoc): number[] {
  return [...new Set([...spatialDependencies(doc),...doc.shapes.filter(s => finitePrimitive(s.prim) === 'sub').map(s => s.p.did)])]
}

export class DesignPackageError extends Error {
  constructor(public reason: 'missing' | 'cycle' | 'invalid', public designName = '') { super(reason) }
}

/** Store each referenced document once, including finite cyclic programs. */
function collect(roots: string[], library: Record<string, Pick<Design, 'name' | 'doc'>>): string[] {
  const status = new Map<string, number>(), order: string[] = []
  for (const root of roots) {
    const stack: { id: string; exit?: boolean }[] = [{ id: root }]
    while (stack.length) {
      const { id, exit } = stack.pop()!
      if (exit) { status.set(id, 2); continue }
      if (status.has(id)) continue
      const d = library[id]
      if (!d) throw new DesignPackageError('missing', id)
      status.set(id, 1); order.push(id)
      stack.push({ id, exit: true })
      for (const did of designDependencies(d.doc).reverse()) {
        if (!Number.isSafeInteger(did) || did < 1) throw new DesignPackageError('invalid', d.name)
        stack.push({ id: `d${did}` })
      }
    }
  }
  return order
}

export function buildDesignPackage(state: { designs: Record<string, Pick<Design, 'name' | 'doc'>> }, roots: string[], name: string, kind: DesignPackage['kind']): DesignPackage {
  roots = [...new Set(roots)]
  const order = collect(roots, state.designs)
  const ids = new Map(order.map((id, i) => [id, i + 1]))
  return validateDesignPackage({ version: order.some(id=>isSpatial(state.designs[id].doc))?2:1, name, kind, roots: roots.map(id => ids.get(id)!), designs: order.map(id => {
    const d = state.designs[id]
    return { id: ids.get(id)!, name: d.name, doc: remapDocument(d.doc, did => ids.get(`d${did}`)!) }
  }) })
}

export function remapDocument(doc: SigilDoc, map: (did: number) => number): SigilDoc {
  const result = structuredClone(doc)
  retireInfinityDoc(result)
  for (const s of result.shapes) if (s.prim === 'sub') s.p.did = map(s.p.did)
  if(isSpatial(result))for(const o of result.spatial.objects)if(o.kind==='planar'||o.kind==='reference'){o.p.did=map(o.p.did);if(o.frame)o.frame.local.did=o.p.did}
  return result
}

export const exportDesignPackage = (bundle: DesignPackage): string => pack(bundle.version===2?'SWDP2.':'SWDP1.', JSON.stringify(bundle))

/** Validate the complete graph before anything enters the player's library. */
export function validateDesignPackage(raw: unknown): DesignPackage {
  const fail = (): never => { throw new DesignPackageError('invalid') }
  if (!raw || typeof raw !== 'object') return fail()
  const p = raw as DesignPackage
  if (![1,2].includes(p.version) || !['design', 'folder'].includes(p.kind) || typeof p.name !== 'string' ||
    !Array.isArray(p.roots) || !Array.isArray(p.designs) || p.designs.length > 2000) return fail()
  const ids = new Set<number>()
  let shapes = 0
  const designs = p.designs.map(d => {
    if (!d || !Number.isSafeInteger(d.id) || d.id < 1 || ids.has(d.id) || typeof d.name !== 'string' ||
      !d.doc || !Array.isArray(d.doc.shapes) || !Number.isSafeInteger(d.doc.nextSeq)) return fail()
    ids.add(d.id)
    if (!validDocumentPaint(d.doc)) return fail()
    shapes+=d.doc.spatial?.objects.length??0;if(shapes>100000)return fail()
    if(d.doc.dimension===3&&(p.version!==2||!validSpatialBody(d.doc.spatial)||d.doc.shapes.length))return fail()
    const seqs = new Set<number>(), shapeIds = new Set<string>()
    for (const s of d.doc.shapes) {
      if (++shapes > 100000 || !s || typeof s.id !== 'string' || !s.id || shapeIds.has(s.id) ||
        !Number.isSafeInteger(s.seq) || s.seq < 1 || seqs.has(s.seq) || !R.primitives.has(finitePrimitive(s.prim)) ||
        !s.p || typeof s.p !== 'object' || Object.values(s.p).some(x => typeof x !== 'number' || !Number.isFinite(x)) ||
        (s.name !== undefined && typeof s.name !== 'string')) return fail()
      shapeIds.add(s.id); seqs.add(s.seq)
      if (s.ink && !validInkBands(s.ink)) return fail()
      if (R.primitives.must(finitePrimitive(s.prim)).params.some(param =>
        !(s.prim === 'spiral' && param.key === 'w' && s.p.w === undefined) && !Number.isFinite(s.p[param.key]))) return fail()
      try { validateShapeParameters(s.prim, s.p, 'design') } catch { return fail() }
      if (s.bind && (typeof s.bind.source !== 'string' || typeof s.bind.construct !== 'string' ||
        !s.bind.args || Object.values(s.bind.args).some(x => typeof x !== 'number' || !Number.isFinite(x)))) return fail()
    }
    if (d.doc.nextSeq < 1 || [...seqs].some(seq => seq >= d.doc.nextSeq) ||
      d.doc.shapes.some(s => s.bind && !shapeIds.has(s.bind.source))) return fail()
    const doc = structuredClone(d.doc), ins = cleanInscription(doc.ins)
    if (doc.purpose !== undefined && doc.purpose !== 'amplifier' && doc.purpose !== 'processing') return fail()
    retireInfinityDoc(doc)
    for (const shape of doc.shapes) {
      const name = cleanShapeName(shape.name)
      if (name) shape.name = name; else delete shape.name
    }
    if (ins) doc.ins = ins; else delete doc.ins
    return { id: d.id, name: d.name.trim().slice(0, 24), doc }
  })
  if (p.roots.some(id => !ids.has(id)) || new Set(p.roots).size !== p.roots.length ||
    p.kind === 'design' && p.roots.length !== 1) return fail()
  const library = Object.fromEntries(designs.map(d => [`d${d.id}`, d]))
  const reachable = collect(p.roots.map(id => `d${id}`), library)
  if (reachable.length !== designs.length) return fail()
  if(designs.some(d=>!validDimensionReferences(d.doc,did=>library[`d${did}`]?.doc,d.id)))return fail()
  for(const d of designs)for(const ref of designDependencies(d.doc)) {
    const child=library[`d${ref}`]
    if(!child||!isSpatial(d.doc)&&isSpatial(child.doc))return fail()
    if(isSpatial(d.doc)) {
      const o=d.doc.spatial.objects.find(o=>(o.kind==='planar'||o.kind==='reference')&&o.p.did===ref)
      if(o&&(o.kind==='planar')===isSpatial(child.doc))return fail()
    }
  }
  const visiting=new Set<number>(),done=new Set<number>()
  const acyclic=(id:number):boolean=>{if(visiting.has(id))return false;if(done.has(id))return true;visiting.add(id)
    const d=library[`d${id}`];if(isSpatial(d.doc)&&spatialDependencies(d.doc).some(child=>isSpatial(library[`d${child}`]?.doc)&&!acyclic(child)))return false
    visiting.delete(id);done.add(id);return true}
  if(designs.some(d=>isSpatial(d.doc)&&!acyclic(d.id)))return fail()
  return { version: designs.some(d=>isSpatial(d.doc))?2:1, kind: p.kind, name: p.name.trim().slice(0, 24), roots: [...p.roots], designs }
}

export function importDesignPackage(code: string): DesignPackage {
  return validateDesignPackage(JSON.parse(unpack(code.trim().startsWith('SWDP2.')?'SWDP2.':'SWDP1.', code)))
}

/** Legacy codes remain readable; their external references cannot be reconstructed. */
export function readDesignShare(code: string): { bundle: DesignPackage } | { legacy: ReturnType<typeof importDesign> } {
  return /^SWDP[12]\./.test(code.trim()) ? { bundle: importDesignPackage(code) } : { legacy: importDesign(code) }
}
