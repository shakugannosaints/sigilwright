/** Screen-space (y down) node position in the ley map's unit-disk coordinates. */
export interface LabelNode { id: string; x: number; y: number }

export type LabelSide = 'below' | 'above' | 'right' | 'left'

const NODE_R = 0.052
interface Box { x0: number; y0: number; x1: number; y1: number }
const boxHits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const circleHits = (b: Box, x: number, y: number, r: number) => {
  const nx = Math.max(b.x0, Math.min(x, b.x1)), ny = Math.max(b.y0, Math.min(y, b.y1))
  return (nx - x) ** 2 + (ny - y) ** 2 < r * r
}

/**
 * Greedy placement of multiplier labels: each labelled node takes the first
 * side whose label box clears every node disc and every label placed so far.
 * Falls back to the side with the fewest overlaps.
 */
export function placeLabels(nodes: LabelNode[], labelled: string[], fontScale = 1): Record<string, { side: LabelSide; dx: number; dy: number }> {
  // Only the text box grows; ley positions and node discs keep their geometry.
  const W = 0.13 * fontScale, H = 0.042 * fontScale
  const gapY = 0.08 + (H - 0.042) / 2
  const sides: [LabelSide, number, number][] = [
    ['below', 0, gapY], ['above', 0, -gapY],
    ['right', NODE_R + W / 2, 0.012], ['left', -NODE_R - W / 2, 0.012],
  ]
  const box = (cx: number, cy: number): Box => ({ x0: cx - W / 2, y0: cy - H / 2, x1: cx + W / 2, y1: cy + H / 2 })
  const out: Record<string, { side: LabelSide; dx: number; dy: number }> = {}
  const placed: Box[] = []
  const byId = new Map(nodes.map(n => [n.id, n]))
  for (const id of labelled) {
    const n = byId.get(id)
    if (!n) continue
    let best: { side: LabelSide; dx: number; dy: number; b: Box; hits: number } | null = null
    for (const [side, dx, dy] of sides) {
      const b = box(n.x + dx, n.y + dy)
      let hits = 0
      for (const m of nodes) if (m.id !== id && circleHits(b, m.x, m.y, NODE_R)) hits++
      for (const p of placed) if (boxHits(b, p)) hits++
      if (!best || hits < best.hits) best = { side, dx, dy, b, hits }
      if (hits === 0) break
    }
    if (best) { out[id] = { side: best.side, dx: best.dx, dy: best.dy }; placed.push(best.b) }
  }
  return out
}
