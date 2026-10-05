import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'
import { captureStageCheckpoints, resetAuditTarget, type StageCheckpoint } from '../tools/simulator/checkpoints'

describe('actual stage checkpoint observation', () => {
  it('records stardust investment for reforge and the player-selected higher targets', () => {
    const g = new Game()
    g.state.automation.ascendTarget = 'u.crown.yield'
    g.state.automation.unityTarget = 'u.law.aether'
    const before = serialize(g.state)
    expect(resetAuditTarget(g, 'reforge')).toBe('f.fire')
    expect(resetAuditTarget(g, 'ascend')).toBe('u.crown.yield')
    expect(resetAuditTarget(g, 'unify')).toBe('u.law.aether')
    expect(serialize(g.state)).toBe(before)
  })
  it('captures the last single-level course before chapter I immediately advances', () => {
    const g = new Game(), captured = new Set<string>(), rows: StageCheckpoint[] = []
    g.state.life.playTime = 300
    captureStageCheckpoints(g, captured, row => rows.push(row))
    for (let n = 1; n <= 3; n++) g.state.research.push(`r.course.1.${n}`)
    g.state.life.playTime = 1200
    captureStageCheckpoints(g, captured, row => rows.push(row))
    expect(rows.map(row => row.phase)).toEqual(['restored-entry', 'middle'])
    g.state.research.push('r.course.1.4', 'r.amp.2')
    g.state.life.playTime = 1260
    const before = serialize(g.state)
    captureStageCheckpoints(g, captured, row => rows.push(row))
    expect(rows.at(-1)).toEqual({ ward: 1, phase: 'late', fraction: 1, hours: .35 })
    expect(serialize(g.state)).toBe(before)
    captureStageCheckpoints(g, captured, row => rows.push(row))
    expect(rows).toHaveLength(3)
  })
  it('does not call a reset valley a restored phase', () => {
    const g = new Game(), rows: StageCheckpoint[] = [], captured = new Set<string>()
    g.state.flags['rebuild.u.ink'] = 2
    captureStageCheckpoints(g, captured, row => rows.push(row))
    expect(rows).toHaveLength(0)
    expect(captured.size).toBe(0)
    g.state.upgrades['u.ink'] = 2
    captureStageCheckpoints(g, captured, row => rows.push(row))
    expect(rows.map(row => row.phase)).toEqual(['restored-entry'])
  })
})
