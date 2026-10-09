import type { ResearchDef } from '../../core/economy/types'

type Node = Pick<ResearchDef, 'id' | 'col' | 'row' | 'requires'>
type Point = { x: number; y: number }
export interface ResearchLayout {
  width: number
  height: number
  positions: Map<string, Point>
  links: { key: string; prerequisite: string; d: string }[]
}

/** Preserve the original continuous tree and both axis orders; remove empty grid lanes only. */
export function researchLayout(nodes: readonly Node[], card: { w: number; h: number; scale: number }): ResearchLayout {
  const gx = 48 * card.scale, gy = 22 * card.scale
  const cols = [...new Set(nodes.map(r => r.col))].sort((a, b) => a - b)
  const rows = [...new Set(nodes.map(r => r.row))].sort((a, b) => a - b)
  const positions = new Map(nodes.map(r => [r.id, {
    x: cols.indexOf(r.col) * (card.w + gx), y: rows.indexOf(r.row) * (card.h + gy),
  }]))
  const links = nodes.flatMap(r => r.requires.filter(id => positions.has(id)).map(id => {
    const a = positions.get(id)!, b = positions.get(r.id)!
    let d: string
    if (a.x === b.x && b.y > a.y && b.y <= a.y + card.h + gy) {
      const x = a.x + card.w / 2, y1 = a.y + card.h, y2 = b.y, mid = (y1 + y2) / 2
      d = `M${x},${y1} C${x},${mid} ${x},${mid} ${x},${y2}`
    } else if (b.x !== a.x + card.w + gx) {
      // Long and wrapped links travel in grid gaps, outside card bodies.
      const x1 = a.x + card.w, y1 = a.y + card.h / 2, lane = x1 + gx / 2, x2 = b.x + card.w / 2, y2 = b.y
      d = `M${x1},${y1} H${lane} V${y2 - gy / 2} H${x2} V${y2}`
    } else {
      const x1 = a.x + card.w, y1 = a.y + card.h / 2, x2 = b.x, y2 = b.y + card.h / 2, mid = (x1 + x2) / 2
      d = `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`
    }
    return { key: `${id}-${r.id}`, prerequisite: id, d }
  }))
  return { positions, links,
    width: cols.length ? cols.length * (card.w + gx) - gx / 2 : 0,
    height: rows.length ? rows.length * (card.h + gy) - gy : 0,
  }
}
