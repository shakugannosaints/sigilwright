import { R } from '../registry'
import type { V2 } from '../math/vec'
import { xfTranslate } from './xf'
import type { Params, ShapeDef, SigilDoc } from './types'

const clone = (d: SigilDoc): SigilDoc => ({ nextSeq: d.nextSeq, shapes: d.shapes.map(s => ({ ...s, p: { ...s.p }, bind: s.bind ? { ...s.bind, args: { ...s.bind.args } } : undefined })) })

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

/** Duplicate shapes (independent copies) with an offset. */
export function duplicateShapes(doc: SigilDoc, ids: string[], d: V2): { doc: SigilDoc; ids: string[] } {
  let cur = doc
  const out: string[] = []
  const xf = xfTranslate(d)
  for (const id of ids) {
    const s = findShape(doc, id)
    if (!s) continue
    const def = R.primitives.must(s.prim)
    const r = addShape(cur, s.prim, def.transform(s.p, xf), { guide: s.guide })
    cur = r.doc
    out.push(r.id)
  }
  return { doc: cur, ids: out }
}

export function cloneDoc(doc: SigilDoc): SigilDoc {
  return clone(doc)
}
