import { R } from '../registry'
import { transformShapePaint } from '../paint/transform'
import { carryAreaPaint, copyAreaPaint, transformAreaPaint } from '../paint/areas'
import { contour, sameContour, INK_EPS } from '../geometry/contour'
import { TAU, angleNear, type V2 } from '../math/vec'
import { xfReflect, xfRotate, xfTranslate } from './xf'
import type { Params, ShapeDef, SigilDoc, Xf } from './types'

const clone = (d: SigilDoc): SigilDoc => d.dimension === 3 ? structuredClone(d) : ({ ...d, nextSeq: d.nextSeq, ...(d.ins ? { ins: { ...d.ins } } : {}), shapes: d.shapes.map(s => ({ ...s, p: { ...s.p }, bind: s.bind ? { ...s.bind, args: { ...s.bind.args } } : undefined })) })

const sameParams = (a: Params, b: Params): boolean => a === b ||
  (Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.prototype.hasOwnProperty.call(b, k) && Object.is(a[k], b[k])))

function sameShape(a: ShapeDef, b: ShapeDef): boolean {
  return a === b || (a.id === b.id && a.seq === b.seq && a.prim === b.prim && a.name === b.name && a.guide === b.guide && sameParams(a.p, b.p) &&
    (a.ink === b.ink || JSON.stringify(a.ink) === JSON.stringify(b.ink)) &&
    (a.paint === b.paint || JSON.stringify(a.paint) === JSON.stringify(b.paint)) &&
    (a.bind === b.bind || (!!a.bind && !!b.bind && a.bind.source === b.bind.source && a.bind.construct === b.bind.construct && sameParams(a.bind.args, b.bind.args))))
}

const sameIns = (a: SigilDoc, b: SigilDoc) => a.ins === b.ins ||
  (!!a.ins && !!b.ins && Object.keys(a.ins).length === Object.keys(b.ins).length &&
    Object.entries(a.ins).every(([k, v]) => Object.is(v, b.ins![k as keyof NonNullable<SigilDoc['ins']>])))

/** Compare immutable editor snapshots without serialising the whole document. */
export function sameDoc(a: SigilDoc, b: SigilDoc): boolean {
  return a === b || (a.dimension === b.dimension && (a.areaPaint === b.areaPaint || JSON.stringify(a.areaPaint) === JSON.stringify(b.areaPaint)) && (a.paint === b.paint || JSON.stringify(a.paint) === JSON.stringify(b.paint)) && (a.spatial === b.spatial || JSON.stringify(a.spatial) === JSON.stringify(b.spatial)) && a.nextSeq === b.nextSeq && a.purpose === b.purpose && sameIns(a, b) && a.shapes.length === b.shapes.length &&
    a.shapes.every((s, i) => sameShape(s, b.shapes[i])))
}

export const cleanShapeName = (value: unknown): string | undefined =>
  typeof value === 'string' ? Array.from(value.trim()).slice(0, 64).join('') || undefined : undefined

/** Change only the label, retaining numeric parameters and construction bindings. */
export function renameShape(doc: SigilDoc, id: string, value: string): SigilDoc {
  const name = cleanShapeName(value), old = doc.shapes.find(s => s.id === id)
  if (!old || old.name === name) return doc
  return { ...doc, shapes: doc.shapes.map(s => {
    if (s.id !== id) return s
    const next = { ...s }
    if (name) next.name = name; else delete next.name
    return next
  }) }
}

/** Presentation labels never participate in geometric or economic cache identity. */
const spatialGeometryBodies=new WeakMap<object,NonNullable<SigilDoc['spatial']>>()
export function withoutShapeNames(doc: SigilDoc): SigilDoc {
  if(doc.dimension===3&&doc.spatial){
    const objects=doc.spatial.objects
    let spatial=spatialGeometryBodies.get(objects)
    if(!spatial){spatial={objects:objects.map(o=>{if(o.name===undefined)return o;const {name:_name,...body}=o;return body}),nextSeq:doc.spatial.nextSeq,workPlane:{x:0,y:0,z:0,rx:0,ry:0,rz:0}};spatialGeometryBodies.set(objects,spatial)}
    return {...doc,spatial}
  }
  if (!doc.shapes.some(s => s.name !== undefined)) return doc
  return { ...doc, shapes: doc.shapes.map(s => {
    if (s.name === undefined) return s
    const { name: _name, ...shape } = s
    return shape
  }) }
}

/** The geometric preview also settles the outer inscription separately. */
export function geometryDoc(doc: SigilDoc): SigilDoc {
  if (doc.dimension === 3) { const {paint:_paint,...base}=withoutShapeNames(doc);return {...base,spatial:base.spatial&&{...base.spatial,objects:base.spatial.objects.map(o=>{const {paint:_paint,...object}=o;return object})}} }
  return { nextSeq: doc.nextSeq, ...(doc.purpose ? { purpose: doc.purpose } : {}), shapes: withoutShapeNames(doc).shapes.map(s => { const { ink: _ink, paint: _paint, ...shape } = s; return shape }) }
}

const purposeDocs = new WeakMap<SigilDoc, Partial<Record<NonNullable<SigilDoc['purpose']>, SigilDoc>>>()
/** Fixed-purpose trials reuse immutable projections without changing the player's draft. */
export function withPurpose(doc: SigilDoc, purpose: NonNullable<SigilDoc['purpose']>): SigilDoc {
  if (doc.purpose === purpose) return doc
  let rows = purposeDocs.get(doc)
  if (!rows) { rows = {}; purposeDocs.set(doc, rows) }
  return rows[purpose] ??= { ...doc, purpose }
}

/**
 * Commands own their mutable copies. Once settled, the editor retains unchanged
 * shapes by reference, so its undo history pays for edits rather than full copies.
 */
export function shareDoc(base: SigilDoc, next: SigilDoc): SigilDoc {
  if (base === next) return base
  if (base.shapes === next.shapes) return sameDoc(base, next) ? base : next
  const byId = new Map(base.shapes.map(s => [s.id, s]))
  const shapes = next.shapes.map(s => {
    const old = byId.get(s.id)
    return old && sameShape(old, s) ? old : s
  })
  const sameShapes = shapes.length === base.shapes.length && shapes.every((s, i) => s === base.shapes[i])
  const shared = { ...next, shapes: sameShapes ? base.shapes : shapes, ...(sameIns(base, next) && base.ins ? { ins: base.ins } : {}) }
  return sameDoc(base, shared) ? base : shared
}

export const shapeId = (seq: number) => `s${seq}`

export function findShape(doc: SigilDoc, id: string): ShapeDef | undefined {
  return doc.shapes.find(s => s.id === id)
}

function normalize(prim: string, p: Params): Params {
  const def = R.primitives.must(prim)
  return def.normalize ? def.normalize(p) : p
}

/** Recompute every derived shape from its source, in document order. Drops bindings to missing sources. */
export function resolveDoc(doc: SigilDoc): SigilDoc {
  const byId = new Map<string, ShapeDef>()
  for (const s of doc.shapes) {
    if (s.bind) {
      const src = byId.get(s.bind.source)
      const con = R.constructs.get(s.bind.construct)
      if (!src || !con) {
        delete s.bind
      } else {
        const d = con.derive(src, s.bind.args, s.prim)
        s.prim = d.prim
        s.p = normalize(d.prim, d.p)
      }
    }
    byId.set(s.id, s)
  }
  return doc
}

export function addShape(doc: SigilDoc, prim: string, p: Params, opts: { guide?: boolean } = {}): { doc: SigilDoc; id: string } {
  const next = clone(doc)
  const seq = next.nextSeq++
  const id = shapeId(seq)
  next.shapes.push({ id, seq, prim, p: normalize(prim, p), ...(opts.guide ? { guide: true } : {}) })
  return { doc: next, id }
}

/** Place a shape as drawn by a tool or command: drawing shortcuts expand into their component shapes. */
export function placeShape(doc: SigilDoc, prim: string, p: Params, opts: { guide?: boolean } = {}): { doc: SigilDoc; ids: string[] } {
  const parts = R.primitives.must(prim).expand?.(p) ?? [{ prim, p }]
  let next = doc
  const ids: string[] = []
  for (const part of parts) {
    const r = addShape(next, part.prim, part.p, opts)
    next = r.doc
    ids.push(r.id)
  }
  return { doc: next, ids }
}
/** Apply a construct to a source shape, creating derived, bound shapes. */
export function applyConstruct(doc: SigilDoc, sourceId: string, constructId: string, opts: Params = {}): { doc: SigilDoc; ids: string[] } {
  const next = clone(doc)
  const src = findShape(next, sourceId)
  const con = R.constructs.get(constructId)
  if (!src || !con) return { doc, ids: [] }
  const ids: string[] = []
  const coloredCopies:{id:string;xf:Xf}[]=[]
  for (const sp of con.spawn(src, opts)) {
    const seq = next.nextSeq++
    const id = shapeId(seq)
    const d = con.derive(src, sp.args, sp.prim)
    const shape:ShapeDef={ id, seq, prim: d.prim, p: normalize(d.prim, d.p), ...(src.guide ? { guide: true } : {}), ...(con.group && src.name ? { name: src.name } : {}), bind: { construct: con.id, source: src.id, args: sp.args } }
    const xf=con.id==='rotate'?xfRotate(sp.args.angle,{x:sp.args.px??0,y:sp.args.py??0}):con.id==='mirror'?xfReflect(sp.args.axis):undefined
    if(xf){shape.paint=transformShapePaint(src,shape,xf);if(src.ink)shape.ink=structuredClone(src.ink);coloredCopies.push({id,xf})}
    next.shapes.push(shape)
    ids.push(id)
  }
  let settled=resolveDoc(next)
  for(const copy of coloredCopies)settled=copyAreaPaint(doc,settled,new Map([[sourceId,copy.id]]),copy.xf)
  return { doc: settled, ids }
}

/** Set new params on a shape. Bound shapes propagate the edit to their source when the construct supports it. */
export function updateShape(doc: SigilDoc, id: string, p: Params): SigilDoc {
  const next = clone(doc)
  applyUpdate(next, id, p, 0)
  return carryAreaPaint(doc, resolveDoc(next))
}

function applyUpdate(doc: SigilDoc, id: string, p: Params, depth: number): void {
  const s = findShape(doc, id)
  if (!s) return
  const np = normalize(s.prim, p)
  if (s.bind && depth < 8) {
    const con = R.constructs.get(s.bind.construct)
    const src = findShape(doc, s.bind.source)
    const inv = con?.inverse && src ? con.inverse(src, s.bind.args, s.prim, np) : null
    if (inv && src) {
      if (inv.args) s.bind.args = { ...s.bind.args, ...inv.args }
      if (inv.source) applyUpdate(doc, src.id, inv.source, depth + 1)
      return
    }
    delete s.bind
  }
  s.p = np
}

/** Translate a set of shapes. Only roots are moved; bound shapes follow through their bindings. */
export function moveShapes(doc: SigilDoc, ids: string[], d: V2): SigilDoc {
  const set = new Set(ids)
  const next = clone(doc)
  const xf = xfTranslate(d)
  // Shapes whose binding chain reaches another selected shape follow that shape.
  const reachesSelected = (s: ShapeDef): boolean => {
    let cur: ShapeDef | undefined = s
    let guard = 0
    while (cur?.bind && guard++ < 16) {
      if (set.has(cur.bind.source)) return true
      cur = findShape(next, cur.bind.source)
    }
    return false
  }
  for (const id of ids) {
    const s = findShape(next, id)
    if (!s || reachesSelected(s)) continue
    const def = R.primitives.must(s.prim)
    applyUpdate(next, id, def.transform(s.p, xf), 0)
  }
  return transformAreaPaint(doc, carryAreaPaint(doc, resolveDoc(next)), new Set(ids), xf)
}

/** Root of a symmetry group (rotate / mirror copies share one root). */
export function groupRoot(doc: SigilDoc, id: string): string {
  let cur = findShape(doc, id)
  let guard = 0
  while (cur?.bind && R.constructs.get(cur.bind.construct)?.group && guard++ < 16) cur = findShape(doc, cur.bind.source)
  return cur?.id ?? id
}

export function groupMembers(doc: SigilDoc, id: string): string[] {
  const root = groupRoot(doc, id)
  return doc.shapes.filter(s => groupRoot(doc, s.id) === root).map(s => s.id)
}

/** Clear construction lines while retaining real shapes and detaching their removed sources. */
export function clearGuides(doc: SigilDoc): SigilDoc {
  if (!doc.shapes.some(s => s.guide)) return doc
  const next = clone(doc)
  next.shapes = next.shapes.filter(s => !s.guide)
  const retained = new Set(next.shapes.map(s => s.id))
  for (const s of next.shapes) if (s.bind && !retained.has(s.bind.source)) delete s.bind
  return carryAreaPaint(doc, resolveDoc(next))
}

/** Delete shapes. Symmetry-group members are removed together; other derived shapes become independent. */
export function deleteShapes(doc: SigilDoc, ids: string[]): SigilDoc {
  const kill = new Set<string>()
  for (const id of ids) for (const m of groupMembers(doc, id)) kill.add(m)
  const next = clone(doc)
  next.shapes = next.shapes.filter(s => !kill.has(s.id))
  for (const s of next.shapes) if (s.bind && kill.has(s.bind.source)) delete s.bind
  return carryAreaPaint(doc, resolveDoc(next))
}

/** Remove coincident copies individually, keeping the first shape and stable ids/sequence numbers. */
export function cleanOverlaps(doc: SigilDoc): { doc: SigilDoc; replacements: Map<string, string> } {
  // Much stricter than analysis/snapping tolerance: only absorb floating-point drift from transforms.
  const tol = INK_EPS
  const ink = new Map<string, WeakMap<Params, ReturnType<typeof contour>>>()
  const physical = (prim: string,p: Params) => {
    let entries=ink.get(prim)
    if (!entries) { entries=new WeakMap(); ink.set(prim,entries) }
    let value=entries.get(p)
    if (!value) { value=contour(R.primitives.must(prim).geom(p).curves); entries.set(p,value) }
    return value
  }
  const sameGeometry = (prim: string, a: Params, b: Params): boolean => {
    const def = R.primitives.get(prim)
    if (!def || !(def.same(a,b,tol) || !def.nested && sameContour(physical(prim,a),physical(prim,b),tol))) return false
    const na = def.nested?.(a), nb = def.nested?.(b)
    // A sub-sigil's analysis compares its ring; cleanup must also preserve the inner drawing's rotation.
    return (!na && !nb) || !!(na && nb && na.did === nb.did && (na.w ?? 1) === (nb.w ?? 1) && angleNear(na.rot, nb.rot, TAU, tol * 2))
  }
  const buckets = new Map<string, ShapeDef[]>()
  const replacements = new Map<string, string>()
  for (const s of doc.shapes) {
    const key = `${s.prim}:${s.guide ? 'guide' : 'ink'}`
    const kept = buckets.get(key) ?? []
    const match = kept.find(k => sameGeometry(s.prim, k.p, s.p))
    if (match) replacements.set(s.id, match.id)
    else { kept.push(s); buckets.set(key, kept) }
  }
  if (!replacements.size) return { doc, replacements }
  const next = clone(doc)
  next.shapes = next.shapes.filter(s => !replacements.has(s.id))
  const byId = new Map<string, ShapeDef>()
  for (const s of next.shapes) {
    const sourceId = s.bind && replacements.get(s.bind.source)
    if (s.bind && sourceId) {
      const src = byId.get(sourceId)
      const con = R.constructs.get(s.bind.construct)
      const d = src && con ? con.derive(src, s.bind.args, s.prim) : null
      if (d && d.prim === s.prim && sameGeometry(s.prim, normalize(d.prim, d.p), s.p)) s.bind.source = sourceId
      else delete s.bind // Keep the surviving drawing in place when a replacement cannot reproduce it.
    }
    byId.set(s.id, s)
  }
  if(next.areaPaint)next.areaPaint={...next.areaPaint,fills:next.areaPaint.fills.map(f=>({...f,loops:f.loops.map(loop=>loop.map(e=>({...e,shape:replacements.get(e.shape)??e.shape})))}))}
  return { doc: carryAreaPaint(doc,next), replacements }
}

/** Make shapes independent of their bindings. */
export function detachShapes(doc: SigilDoc, ids: string[]): SigilDoc {
  const next = clone(doc)
  for (const s of next.shapes) if (ids.includes(s.id)) delete s.bind
  return next
}

export function setGuide(doc: SigilDoc, ids: string[], guide: boolean): SigilDoc {
  const next = clone(doc)
  for (const s of next.shapes) {
    if (!ids.includes(s.id)) continue
    if (guide) s.guide = true
    else delete s.guide
  }
  return carryAreaPaint(doc, next)
}

/** Replace a shape's primitive in place (e.g. extend a segment into a ray). */
export function replacePrim(doc: SigilDoc, id: string, prim: string, p: Params): SigilDoc {
  const next = clone(doc)
  const s = findShape(next, id)
  if (!s) return doc
  s.prim = prim
  s.p = normalize(prim, p)
  delete s.bind
  return carryAreaPaint(doc, resolveDoc(next))
}

/** Duplicate shapes with an offset. Construction links among the copies are kept wherever they still hold. */
export function duplicateShapes(doc: SigilDoc, ids: string[], d: V2): { doc: SigilDoc; ids: string[] } {
  const set = new Set(ids)
  return insertShapes(doc, doc.shapes.filter(s => set.has(s.id)), xfTranslate(d), doc)
}
export function cloneDoc(doc: SigilDoc): SigilDoc {
  return clone(doc)
}

/**
 * Give shapes new params while keeping every binding that still holds: a bound shape keeps its link when
 * its construct reproduces the new params from the (new) source; otherwise it becomes independent.
 */
function settle(next: SigilDoc, targets: Map<string, Params>): SigilDoc {
  for (const s of next.shapes) { const t = targets.get(s.id); if (t) s.p = normalize(s.prim, t) }
  const byId = new Map<string, ShapeDef>()
  for (const s of next.shapes) {
    if (targets.has(s.id) && s.bind) {
      const src = byId.get(s.bind.source)
      const con = R.constructs.get(s.bind.construct)
      const d = src && con ? con.derive(src, s.bind.args, s.prim) : null
      const ok = !!d && d.prim === s.prim && R.primitives.must(s.prim).same(normalize(d.prim, d.p), s.p, 1e-6)
      if (!ok) delete s.bind
    }
    byId.set(s.id, s)
  }
  return resolveDoc(next)
}

/**
 * Insert copies of `shapes` (from any document) as new shapes, in their order. Bindings between the copied
 * shapes are kept; bindings to shapes outside the set become independent shapes at their current place.
 * `xf` optionally transforms the copies (e.g. a paste offset).
 */
export function insertShapes(doc: SigilDoc, shapes: readonly ShapeDef[], xf?: Xf, source?: SigilDoc): { doc: SigilDoc; ids: string[] } {
  const next = clone(doc)
  const map = new Map<string, string>()
  const targets = new Map<string, Params>()
  for (const src of shapes) {
    const def = R.primitives.get(src.prim)
    if (!def) continue
    const seq = next.nextSeq++
    const id = shapeId(seq)
    map.set(src.id, id)
    const p = xf ? def.transform(src.p, xf) : { ...src.p }
    const bind = src.bind && map.has(src.bind.source) ? { construct: src.bind.construct, source: map.get(src.bind.source)!, args: { ...src.bind.args } } : undefined
    next.shapes.push({ id, seq, prim: src.prim, p: normalize(src.prim, p), ...(src.name ? { name: src.name } : {}), ...(src.guide ? { guide: true } : {}),
      ...(src.ink ? { ink: structuredClone(src.ink) } : {}), ...(src.paint ? { paint: xf ? transformShapePaint(src, { ...src, p }, xf) : structuredClone(src.paint) } : {}), ...(bind ? { bind } : {}) })
    targets.set(id, p)
  }
  const settled = settle(next, targets)
  return { doc: source ? copyAreaPaint(source, settled, map, xf ?? xfTranslate({x:0,y:0})) : settled, ids: [...map.values()] }
}

/** Apply a similarity transform (rotate / scale / reflect / translate) to a set of shapes as a whole. */
export function transformShapes(doc: SigilDoc, ids: string[], xf: Xf): SigilDoc {
  const next = clone(doc)
  const targets = new Map<string, Params>()
  for (const id of ids) {
    const s = findShape(next, id)
    if (s) {
      const p = R.primitives.must(s.prim).transform(s.p, xf)
      s.paint = transformShapePaint(s, { ...s, p }, xf)
      targets.set(id, p)
    }
  }
  const settled = settle(next, targets)
  return transformAreaPaint(doc, carryAreaPaint(doc, settled), new Set(ids), xf)
}

/**
 * Centre and radius of a set of shapes as a whole: the centre of their bounding box (exactly the ward centre
 * when it lies within `snapTol` of it) and the radius that encloses them from there.
 */
export function shapesFrame(doc: SigilDoc, ids: string[], snapTol = 0): { c: V2; r: number } | null {
  const pts: V2[] = []
  for (const id of ids) {
    const s = findShape(doc, id)
    const g = s && R.primitives.get(s.prim)?.geom(s.p)
    if (!g) continue
    for (const c of g.curves) {
      if (c.t === 'circle') pts.push({ x: c.c.x - c.r, y: c.c.y - c.r }, { x: c.c.x + c.r, y: c.c.y + c.r })
      else if (c.t === 'seg') pts.push(c.a, c.b)
      else pts.push(c.o)
    }
  }
  if (!pts.length) return null
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y)
  let c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  if (Math.hypot(c.x, c.y) <= snapTol) c = { x: 0, y: 0 }
  const r = Math.max(...pts.map(p => Math.hypot(p.x - c.x, p.y - c.y)))
  return { c, r }
}
