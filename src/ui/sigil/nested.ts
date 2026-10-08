import { R } from '../../core/registry'
import type { ShapeDef, SigilDoc } from '../../core/sigil/types'

const NEST_DRAW_DEPTH = 3

export interface NestedUse {
  id: string
  ref: string
  c: { x: number; y: number }
  r: number
  rot: number
  w?: number
}

export interface NestedDefinition {
  key: string
  doc: SigilDoc
  depth: number
  children: NestedUse[]
}

/**
 * Share equivalent documents at each drawing depth. Only ancestors reachable
 * within the remaining drawing depth affect a cycle cutoff and the cache key.
 * Instance transforms remain independent. Every surface starts at the first
 * reference edge, so a root's identity cannot hide its self-reference or consume
 * a drawing level. Repeated referenced documents still stop at the cycle cutoff.
 */
export function buildNestedDrawing(shapes: ShapeDef[], lookup: (id: string) => SigilDoc | undefined) {
  const definitions = new Map<string, NestedDefinition>()
  const docs = new Map<string, SigilDoc | undefined>()
  const edges = new Map<string, string[]>()
  const reach = new Map<string, boolean>()
  const get = (id: string) => {
    if (!docs.has(id)) docs.set(id, lookup(id))
    return docs.get(id)
  }
  const reaches = (id: string, target: string, steps: number): boolean => {
    if (steps <= 0) return false
    const key = `${id}|${target}|${steps}`
    const cached = reach.get(key)
    if (cached !== undefined) return cached
    let children = edges.get(id)
    if (!children) {
      children = [...new Set(get(id)?.shapes.filter(s => !s.guide).flatMap(s => {
        const n = R.primitives.get(s.prim)?.nested?.(s.p)
        return n ? [`d${n.did}`] : []
      }) ?? [])]
      edges.set(id, children)
    }
    const found = children.some(child => child === target || reaches(child, target, steps - 1))
    reach.set(key, found)
    return found
  }
  const visit = (shapes: ShapeDef[], ancestors: string[]): NestedUse[] => {
    const uses: NestedUse[] = []
    for (const shape of shapes) {
      const n = R.primitives.get(shape.prim)?.nested?.(shape.p)
      if (!n) continue
      const id = `d${n.did}`
      const doc = get(id)
      if (!doc || ancestors.includes(id) || ancestors.length > NEST_DRAW_DEPTH) continue
      const blocked = ancestors.filter(a => reaches(id, a, NEST_DRAW_DEPTH - ancestors.length)).sort()
      const key = [`depth${ancestors.length}`, ...blocked, id].join('/')
      if (!definitions.has(key)) {
        const definition: NestedDefinition = { key, doc, depth: ancestors.length, children: [] }
        definitions.set(key, definition)
        definition.children = visit(doc.shapes.filter(s => !s.guide), [...ancestors, id])
      }
      uses.push({ id: shape.id, ref: key, c: n.c, r: n.r, rot: n.rot, ...(n.w === -1 ? { w: -1 } : {}) })
    }
    return uses
  }
  const roots = visit(shapes, [])
  return { roots, definitions: [...definitions.values()] }
}
