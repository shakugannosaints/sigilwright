import type { ResearchDef } from '../../core/economy/types'

type Node = Pick<ResearchDef, 'id' | 'tier' | 'col' | 'row' | 'requires'>
type Point = { x: number; y: number }
export interface ResearchLayout {
  width: number
  height: number
  positions: Map<string, Point>
  groups: { tier: number; engineering: boolean; y: number }[]
  links: { key: string; prerequisite: string; d: string }[]
}

/** Presentation only: preserve research order and prerequisites, close unused grid lanes. */
export function researchLayout(nodes: readonly Node[], card: { w: number; h: number; scale: number }): ResearchLayout {
  const gx = 48 * card.scale, gy = 22 * card.scale, heading = 30 * card.scale, gap = 30 * card.scale
  const positions = new Map<string, Point>()
  const groups: ResearchLayout['groups'] = []
  let width = 0, y = 0
  const tiers = [...new Set(nodes.map(r => r.tier ?? 1))].sort((a, b) => a - b)
  for (const tier of tiers) {
    const chapter = nodes.filter(r => (r.tier ?? 1) === tier)
    for (const engineering of [false, true]) {
      const group = chapter.filter(r => r.id.startsWith('r.course.') === engineering)
      if (!group.length) continue
      groups.push({ tier, engineering, y })
      y += heading
      const cols = [...new Set(group.map(r => r.col))].sort((a, b) => a - b)
      const rows = [...new Set(group.map(r => r.row))].sort((a, b) => a - b)
      for (const r of group) positions.set(r.id, { x: cols.indexOf(r.col) * (card.w + gx), y: y + rows.indexOf(r.row) * (card.h + gy) })
      width = Math.max(width, cols.length * (card.w + gx) - gx)
      y += rows.length * (card.h + gy) - gy + gap
    }
  }
  const links = nodes.flatMap(r => r.requires.filter(id => positions.has(id)).map(id => {
    const a = positions.get(id)!, b = positions.get(r.id)!
    let d: string
    if (a.x === b.x && b.y > a.y && b.y <= a.y + card.h + gy) {
      const x = a.x + card.w / 2, y1 = a.y + card.h, y2 = b.y, mid = (y1 + y2) / 2
      d = `M${x},${y1} C${x},${mid} ${x},${mid} ${x},${y2}`
    } else if (b.x !== a.x + card.w + gx) {
      // Long, wrapped and cross-chapter links travel in grid gaps, outside card bodies.
      const x1 = a.x + card.w, y1 = a.y + card.h / 2, lane = x1 + gx / 2, x2 = b.x + card.w / 2, y2 = b.y
      d = `M${x1},${y1} H${lane} V${y2 - gy / 2} H${x2} V${y2}`
    } else {
      const x1 = a.x + card.w, y1 = a.y + card.h / 2, x2 = b.x, y2 = b.y + card.h / 2, mid = (x1 + x2) / 2
      d = `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`
    }
    return { key: `${id}-${r.id}`, prerequisite: id, d }
  }))
  return { positions, groups, links, width: width + gx / 2, height: Math.max(0, y - gap) }
}
