import type { AnalysisLine, ShapeDef, SigilDoc } from '../../core/sigil/types'
import type { V2 } from '../../core/math/vec'

export interface RuleChange {
  rule: string; before?: AnalysisLine; after?: AnalysisLine
  current: string[]; old: ShapeDef[]; points: V2[]; oldPoints: V2[]
}
const pointKey = (p: V2) => `${Math.round(p.x * 1e9)},${Math.round(p.y * 1e9)}`
const metrics = (l?: AnalysisLine) => [l?.count, l?.mul, l?.ampMul, l?.tMul, l?.value, l?.ampWeightShare, l?.ampThroughputShare]
/** Compare retained evidence once per completed solve, independent of total output. */
export function ruleChanges(before: AnalysisLine[], after: AnalysisLine[], saved: SigilDoc, current: SigilDoc): RuleChange[] {
  const keep = (l: AnalysisLine) => l.active && l.phase !== 'core' && l.rule !== 'ld.settle'
  const a = new Map(before.filter(keep).map(l => [l.rule, l])), b = new Map(after.filter(keep).map(l => [l.rule, l]))
  const oldShapes = new Map(saved.shapes.map(s => [s.id, s])), newShapes = new Map(current.shapes.map(s => [s.id, s]))
  // Many cores share the same supporting ink. Give each distinct signature a
  // local number shared by both drawings, without rounding any parameters.
  const signatures = new Map<string, number>()
  const shapeKeys = (shapes: Map<string, ShapeDef>) => {
    const keys = new Map<string, number>()
    return (id: string) => {
      const known = keys.get(id)
      if (known !== undefined) return known
      const s = shapes.get(id)
      const signature = s ? JSON.stringify([id, s.prim, Object.entries(s.p).sort(([a], [b]) => a.localeCompare(b))]) : id
      let key = signatures.get(signature)
      if (key === undefined) { key = signatures.size; signatures.set(signature, key) }
      keys.set(id, key)
      return key
    }
  }
  const oldKey = shapeKeys(oldShapes), newKey = shapeKeys(newShapes)
  const keyedHits = (line: AnalysisLine | undefined, key: (id: string) => number) =>
    line?.hits?.map(h => ({
      highlight: h.highlight,
      key: JSON.stringify([h.mul, h.ampWeightShare, h.ampThroughputShare, h.highlight.map(key).sort((a, b) => a - b)]),
    }))
  const result: RuleChange[] = []
  for (const rule of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(rule), y = b.get(rule)
    const useHits = !x || !y || !!x.hits && !!y.hits
    const oldHits = useHits ? keyedHits(x, oldKey) : undefined, newHits = useHits ? keyedHits(y, newKey) : undefined
    const oldKeys = new Set(oldHits?.map(h => h.key)), newKeys = new Set(newHits?.map(h => h.key))
    const removed = oldHits?.filter(h => !newKeys.has(h.key)).flatMap(h => h.highlight)
    const added = newHits?.filter(h => !oldKeys.has(h.key)).flatMap(h => h.highlight)
    const op = new Set(x?.points.map(pointKey)), np = new Set(y?.points.map(pointKey))
    const oldPoints = x?.points.filter(p => !np.has(pointKey(p))) ?? [], points = y?.points.filter(p => !op.has(pointKey(p))) ?? []
    const oldIds = removed ?? x?.highlight.filter(id => !y?.highlight.includes(id) || oldKey(id) !== newKey(id)) ?? []
    const newIds = added ?? y?.highlight.filter(id => !x?.highlight.includes(id) || oldKey(id) !== newKey(id)) ?? []
    if (x && y && JSON.stringify(metrics(x)) === JSON.stringify(metrics(y)) && !oldIds.length && !newIds.length && !oldPoints.length && !points.length) continue
    // A numerical multiplier change may reuse exactly the same geometry.
    const fallback = !oldIds.length && !newIds.length && !oldPoints.length && !points.length
    result.push({ rule, before: x, after: y, current: [...new Set(fallback ? y?.highlight : newIds)],
      old: [...new Set(fallback ? x?.highlight : oldIds)].flatMap(id => oldShapes.get(id) ? [oldShapes.get(id)!] : []), points, oldPoints })
  }
  return result
}
