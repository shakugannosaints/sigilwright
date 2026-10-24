import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { applyReset } from '../src/core/economy/reset'
import { retirePostInfinity } from '../src/core/save/retiredStage'
import { emptyDoc } from '../src/core/sigil/types'
import { cloneSaveState, deserialize, exportSave, importSave, serialize } from '../src/core/save/save'

const namedId = R.named.all()[0].id
const leyId = R.leyNamed.all()[0].id

describe('named diagram discovery saves', () => {
  it('defaults empty and round-trips discoveries without collecting or granting rewards', () => {
    const state = newState(100)
    expect(state.namedDiscoveries).toEqual({})
    expect(state.leyDiscoveries).toEqual({})
    state.namedDiscoveries[namedId] = 10
    state.leyDiscoveries[leyId] = 20
    for (const restored of [deserialize(serialize(state)), importSave(exportSave(state))]) {
      expect(restored.namedDiscoveries).toEqual({ [namedId]: 10 })
      expect(restored.leyDiscoveries).toEqual({ [leyId]: 20 })
      expect(restored.named).toEqual({})
      expect(restored.flags[`ley.${leyId}`]).toBeUndefined()
      expect(restored.res).toEqual(state.res)
    }
    const clone = cloneSaveState(state)
    clone.namedDiscoveries[namedId] = 30
    clone.leyDiscoveries[leyId] = 40
    expect(state.namedDiscoveries[namedId]).toBe(10)
    expect(state.leyDiscoveries[leyId]).toBe(20)
  })

  it('restores discoveries for every formally collected registered entry in legacy saves', () => {
    const raw = JSON.parse(serialize(newState(100)))
    delete raw.namedDiscoveries
    delete raw.leyDiscoveries
    raw.named = Object.fromEntries(R.named.all().map((entry, i) => [entry.id, i + 1]))
    for (const entry of R.leyNamed.all()) raw.flags[`ley.${entry.id}`] = 1
    const restored = deserialize(JSON.stringify(raw))
    expect(restored.namedDiscoveries).toEqual(raw.named)
    expect(restored.leyDiscoveries).toEqual(Object.fromEntries(R.leyNamed.all().map(entry => [entry.id, 100])))
    expect(restored.named).toEqual(raw.named)
    for (const entry of R.leyNamed.all()) expect(restored.flags[`ley.${entry.id}`]).toBe(1)
  })

  it('keeps legacy uncollected discoveries empty and preserves unknown collection data', () => {
    const raw = JSON.parse(serialize(newState()))
    delete raw.namedDiscoveries
    delete raw.leyDiscoveries
    raw.named['future.named'] = 50
    raw.flags['ley.future'] = 1
    raw.futureDiscoveryData = { version: 2 }
    const restored = deserialize(JSON.stringify(raw))
    expect(restored.namedDiscoveries).toEqual({})
    expect(restored.leyDiscoveries).toEqual({})
    const encoded = JSON.parse(serialize(restored))
    expect(encoded.named['future.named']).toBe(50)
    expect(encoded.flags['ley.future']).toBe(1)
    expect(encoded.futureDiscoveryData).toEqual({ version: 2 })
  })

  it.each([0, -1, null, '100', true, {}, Number.POSITIVE_INFINITY])('filters invalid timestamps without collecting entries: %s', time => {
    const raw = JSON.parse(serialize(newState()))
    raw.namedDiscoveries = { [namedId]: time, unknown: 10 }
    raw.leyDiscoveries = { [leyId]: time, unknown: 10 }
    const restored = deserialize(JSON.stringify(raw))
    expect(restored.namedDiscoveries).toEqual({})
    expect(restored.leyDiscoveries).toEqual({})
  })

  it.each([null, [], true, 'invalid'])('defaults malformed discovery containers to empty: %s', discoveries => {
    const raw = JSON.parse(serialize(newState()))
    raw.namedDiscoveries = discoveries
    raw.leyDiscoveries = discoveries
    const restored = deserialize(JSON.stringify(raw))
    expect(restored.namedDiscoveries).toEqual({})
    expect(restored.leyDiscoveries).toEqual({})
  })

  it('preserves existing discovery timestamps and supplies a positive legacy fallback', () => {
    const raw = JSON.parse(serialize(newState(0)))
    raw.named[namedId] = 30
    raw.flags[`ley.${leyId}`] = 1
    raw.namedDiscoveries[namedId] = 10
    raw.leyDiscoveries[leyId] = 20
    let restored = deserialize(JSON.stringify(raw))
    expect(restored.namedDiscoveries[namedId]).toBe(10)
    expect(restored.leyDiscoveries[leyId]).toBe(20)
    delete raw.leyDiscoveries
    restored = deserialize(JSON.stringify(raw))
    expect(restored.leyDiscoveries[leyId]).toBe(1)
  })

  it.each(['reforge', 'ascend', 'unity'] as const)('retains discoveries through %s reset', layer => {
    const g = new Game()
    g.state.namedDiscoveries[namedId] = 10
    g.state.leyDiscoveries[leyId] = 20
    applyReset(g.state, g.stats, layer)
    expect(g.state.namedDiscoveries).toEqual({ [namedId]: 10 })
    expect(g.state.leyDiscoveries).toEqual({ [leyId]: 20 })
  })

  it('preserves legacy-stage discoveries while retaining drawings without sharing mutable dictionaries', () => {
    const g = new Game(), id = g.createDesign('N0 source', emptyDoc()), old = g.state
    old.namedDiscoveries[namedId] = 10
    old.leyDiscoveries[leyId] = 20
    old.flags['ink.0']=1;g.state=retirePostInfinity(old) as unknown as typeof old;expect(g.state.designs[id]).toBeDefined()
    expect(g.state.namedDiscoveries).toEqual({[namedId]:10})
    expect(g.state.leyDiscoveries).toEqual({[leyId]:20})
    expect(g.state.namedDiscoveries).not.toBe(old.namedDiscoveries)
    expect(g.state.leyDiscoveries).not.toBe(old.leyDiscoveries)
  })
})
