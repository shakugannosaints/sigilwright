import { describe, expect, it } from 'vitest'
import { wouldCycle } from '../src/core/graph/solve'
import type { Blueprint } from '../src/core/graph/types'

const link = (from: string, to: string, id = from + to) => ({ id, from, to, fromPort: 'out', toPort: 'in' })

describe('blueprint connection reachability', () => {
  it('matches transitive closure for every directed graph on three nodes', () => {
    const ids = ['a', 'b', 'c']
    for (let mask = 0; mask < 1 << 9; mask++) {
      const reachable = ids.map((_, i) => ids.map((_, j) => !!(mask & 1 << (i * 3 + j))))
      const bp: Blueprint = { nodes: [], links: ids.flatMap((from, i) => ids.flatMap((to, j) => reachable[i][j] ? [link(from, to)] : [])) }
      for (let k = 0; k < ids.length; k++) for (let i = 0; i < ids.length; i++) for (let j = 0; j < ids.length; j++) {
        reachable[i][j] ||= reachable[i][k] && reachable[k][j]
      }
      for (let from = 0; from < ids.length; from++) for (let to = 0; to < ids.length; to++) {
        expect(wouldCycle(bp, ids[from], ids[to]), `graph=${mask}, ${ids[from]} -> ${ids[to]}`).toBe(from === to || reachable[to][from])
      }
    }
  })

  it('handles parallel edges, disconnected cycles and links without node records', () => {
    const bp: Blueprint = { nodes: [], links: [link('a', 'b'), link('a', 'b', 'duplicate'), link('b', 'c'), link('x', 'y'), link('y', 'x')] }
    expect(wouldCycle(bp, 'c', 'a')).toBe(true)
    expect(wouldCycle(bp, 'a', 'c')).toBe(false)
    expect(wouldCycle(bp, 'a', 'x')).toBe(false)
    expect(wouldCycle(bp, 'missing', 'missing')).toBe(true)
    expect(wouldCycle(bp, 'missing', 'a')).toBe(false)
  })
})
