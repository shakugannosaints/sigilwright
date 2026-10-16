import type { Game } from '../../core/economy/game'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'
import { addShape } from '../../core/sigil/ops'

const put = (doc: SigilDoc, prim: string, p: Record<string, number>) => addShape(doc, prim, p).doc
const circle = (d: SigilDoc, r: number) => put(d, 'circle', { cx: 0, cy: 0, r })
const poly = (d: SigilDoc, prim: string, R: number, rot = Math.PI / 2) => put(d, prim, { cx: 0, cy: 0, R, rot })
export type SubarraySample = 'fire' | 'aether' | 'curve' | 'cycle'

/** Two independent streamline loops, with incircles that do not replace them. */
export function curveSampleDocument(): SigilDoc {
  let d = emptyDoc()
  for (const cx of [-.4, .4]) {
    d = put(d, 'tri', { cx, cy: 0, R: .25, rot: Math.PI / 2 })
    d = put(d, 'circle', { cx, cy: 0, r: .125 })
    d = put(d, 'arc', { x1: cx - .3, y1: 0, x2: cx + .3, y2: 0, h: .3 })
    d = put(d, 'arc', { x1: cx + .3, y1: 0, x2: cx - .3, y2: 0, h: .3 })
  }
  return d
}

/** Public, editable examples also used as the ordinary calibration baseline.
 * These only create drawings: no resources, rules or production are granted. */
export function createSubarraySample(g: Game, kind: SubarraySample, references = 12): string[] {
  if (!g.hasResearch('r.sub') || kind === 'curve' && !g.hasResearch('r.arc') || kind === 'cycle' && g.stats.get('sub.cycles') < 1) return []
  const save = (name: string, doc: SigilDoc) => {
    const length = Math.min(36, Math.floor(g.stats.get('ins.slots')))
    if (length >= 3) doc = { ...doc, ins: { text: kind === 'aether' ? `Q${'R'.repeat(length - 2)}S` : `A${'B'.repeat(length - 2)}C` } }
    const id = g.createDesign(name, doc)
    // The same real drawing discovery as the studio, including chained rules.
    for (let pass = 0; pass < 3; pass++) g.notice(g.analysisFor(id)!)
    return id
  }
  const phi = (1 + Math.sqrt(5)) / 2, aether = kind === 'aether', n = aether ? 5 : 6
  let leaf = emptyDoc()
  const rings = new Set<number>()
  const ring = (r: number) => { const key = Math.round(r * 1e9); if (!rings.has(key)) { leaf = circle(leaf, r); rings.add(key) } }
  for (let j = 0; j < (aether ? 2 : 3); j++) {
    const r = .94 * (aether ? 1 / phi : .5) ** j
    if (aether) {
      leaf = poly(leaf, 'pent', r)
      leaf = put(leaf, 'star', { cx: 0, cy: 0, R: r, rot: Math.PI / 2, n: 5, k: 2 })
      leaf = poly(leaf, 'pent', r / phi ** 2, Math.PI / 2 + Math.PI / 5)
      for (const x of [r, r * Math.cos(Math.PI / 5), r / phi ** 2, r / phi ** 2 * Math.cos(Math.PI / 5)]) ring(x)
    } else {
      leaf = poly(poly(leaf, 'tri', r), 'tri', r, Math.PI / 2 + Math.PI / 3)
      ring(r); ring(r / 2)
    }
  }
  for (let i = 0; i < n; i++) leaf = put(leaf, 'ray', { x: 0, y: 0, a: Math.PI / 2 + i * 2 * Math.PI / n })
  const frame = (child: number) => {
    let d = circle(poly(emptyDoc(), aether ? 'pent' : 'tri', .475), .475)
    if (!aether) d = poly(d, 'tri', .475, Math.PI / 2 + Math.PI / 3)
    for (let i = 0; i < references; i++) d = put(d, 'sub', { did: child, cx: 0, cy: 0, r: .95, rot: i * 2 * Math.PI / (n * references) })
    for (let i = 0; i < 2 * n; i++) d = put(d, 'ray', { x: 0, y: 0, a: Math.PI / 2 + i * Math.PI / n })
    return d
  }
  if (kind === 'curve') {
    // A circumcircle already supplies streamline. An extra outer arc loop can
    // improve echo, but the former sample falls short of the curve gate.
    // These independent loops provide enough contribution and share to qualify.
    return [save('样机 · 闭合流线', curveSampleDocument())]
  }
  if (leaf.shapes.some(s => !g.isUnlocked('prim', s.prim))) return []
  const prefix = `样机 · ${aether ? '玄' : kind === 'cycle' ? '回环' : '炎核'}`
  const ids = [save(`${prefix}内核`, leaf)]
  for (let depth = 1; depth <= (kind === 'cycle' ? 2 : g.economicSubDepth()); depth++)
    ids.push(save(`${prefix} ${depth} 层`, frame(Number(ids.at(-1)!.slice(1)))))
  if (kind === 'cycle') g.saveDesign(ids[1], { ...g.state.designs[ids[1]].doc, shapes: g.state.designs[ids[1]].doc.shapes.map(s =>
    s.prim === 'sub' ? { ...s, p: { ...s.p, did: Number(ids[2].slice(1)) } } : s) })
  return ids
}

export function subarrayReferences(g: Game, root: string): { id: string; depth: number; repeats: boolean }[] {
  const rows: { id: string; depth: number; repeats: boolean }[] = []
  const seen = new Set<string>()
  const visit = (id: string, depth: number, path: Set<string>) => {
    if (seen.has(`${id}:${depth}`) || depth > g.economicSubDepth()) return
    seen.add(`${id}:${depth}`); rows.push({ id, depth, repeats: path.has(id) })
    for (const did of new Set(g.state.designs[id]?.doc.shapes.filter(s => !s.guide && s.prim === 'sub').map(s => `d${s.p.did}`)))
      visit(did, depth + 1, new Set([...path, id]))
  }
  visit(root, 0, new Set())
  return rows
}
