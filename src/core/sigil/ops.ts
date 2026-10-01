import { R } from '../registry'
import type { V2 } from '../math/vec'
import { xfTranslate } from './xf'
import type { Params, ShapeDef, SigilDoc, Xf } from './types'

const clone = (d: SigilDoc): SigilDoc => ({ nextSeq: d.nextSeq, ...(d.ins ? { ins: { ...d.ins } } : {}), shapes: d.shapes.map(s => ({ ...s, p: { ...s.p }, bind: s.bind ? { ...s.bind, args: { ...s.bind.args } } : undefined })) })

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
  for (const sp of con.spawn(src, opts)) {
    const seq = next.nextSeq++
    const id = shapeId(seq)
    const d = con.derive(src, sp.args, sp.prim)
    next.shapes.push({ id, seq, prim: d.prim, p: normalize(d.prim, d.p), ...(src.guide ? { guide: true } : {}), bind: { construct: con.id, source: src.id, args: sp.args } })
    ids.push(id)
  }
  return { doc: resolveDoc(next), ids }
}

/** Set new params on a shape. Bound shapes propagate the edit to their source when the construct supports it. */
export function updateShape(doc: SigilDoc, id: string, p: Params): SigilDoc {
  const next = clone(doc)
  applyUpdate(next, id, p, 0)
  return resolveDoc(next)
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
  return resolveDoc(next)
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

/** Delete shapes. Symmetry-group members are removed together; other derived shapes become independent. */
export function deleteShapes(doc: SigilDoc, ids: string[]): SigilDoc {
  const kill = new Set<string>()
  for (const id of ids) for (const m of groupMembers(doc, id)) kill.add(m)
  const next = clone(doc)
  next.shapes = next.shapes.filter(s => !kill.has(s.id))
  for (const s of next.shapes) if (s.bind && kill.has(s.bind.source)) delete s.bind
  return resolveDoc(next)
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
  return next
}

/** Replace a shape's primitive in place (e.g. extend a segment into a ray). */
export function replacePrim(doc: SigilDoc, id: string, prim: string, p: Params): SigilDoc {
  const next = clone(doc)
  const s = findShape(next, id)
  if (!s) return doc
  s.prim = prim
  s.p = normalize(prim, p)
  delete s.bind
  return resolveDoc(next)
}

/** Duplicate shapes with an offset. Construction links among the copies are kept wherever they still hold. */
export function duplicateShapes(doc: SigilDoc, ids: string[], d: V2): { doc: SigilDoc; ids: string[] } {
  const set = new Set(ids)
  return insertShapes(doc, doc.shapes.filter(s => set.has(s.id)), xfTranslate(d))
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
export function insertShapes(doc: SigilDoc, shapes: readonly ShapeDef[], xf?: Xf): { doc: SigilDoc; ids: string[] } {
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
    next.shapes.push({ id, seq, prim: src.prim, p: normalize(src.prim, p), ...(src.guide ? { guide: true } : {}), ...(bind ? { bind } : {}) })
    targets.set(id, p)
  }
  return { doc: settle(next, targets), ids: [...map.values()] }
}

/** Apply a similarity transform (rotate / scale / reflect / translate) to a set of shapes as a whole. */
export function transformShapes(doc: SigilDoc, ids: string[], xf: Xf): SigilDoc {
  const next = clone(doc)
  const targets = new Map<string, Params>()
  for (const id of ids) {
    const s = findShape(next, id)
    if (s) targets.set(id, R.primitives.must(s.prim).transform(s.p, xf))
  }
  return settle(next, targets)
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
