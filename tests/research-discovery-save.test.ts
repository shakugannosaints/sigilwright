import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { newState } from '../src/core/economy/state'
import { cloneSaveState, deserialize, exportSave, importSave, serialize } from '../src/core/save/save'

afterEach(() => vi.restoreAllMocks())

describe('research discovery saves', () => {
  it('starts empty and round-trips discoveries independently of purchases and history', () => {
    const state = newState()
    expect(state.researchDiscoveries).toEqual([])
    state.researchDiscoveries = ['r.hex', 'r.square']
    for (const restored of [deserialize(serialize(state)), importSave(exportSave(state))]) {
      expect(restored.researchDiscoveries).toEqual(['r.hex', 'r.square'])
      expect(restored.research).toEqual([])
      expect(restored.researchHistory).toEqual([])
    }
    const clone = cloneSaveState(state)
    clone.researchDiscoveries.push('r.segment')
    expect(state.researchDiscoveries).toEqual(['r.hex', 'r.square'])
  })

  it('defaults legacy saves to empty without treating purchases as discoveries', () => {
    const raw = JSON.parse(serialize(newState()))
    delete raw.researchDiscoveries
    raw.research = ['r.square']
    raw.researchHistory = ['r.hex']
    const restored = deserialize(JSON.stringify(raw))
    expect(restored.researchDiscoveries).toEqual([])
    expect(restored.researchHistory).toEqual(['r.hex', 'r.square'])
  })

  it('deduplicates eligible IDs and discards malformed, unknown and ineligible entries', () => {
    const originalGet = R.research.get.bind(R.research)
    const base = R.research.must('r.square')
    const fixtures = [
      { ...base, id: 'test.discovery.disabled', disabled: true },
      { ...base, id: 'test.discovery.retired', retired: true },
      { ...base, id: 'test.discovery.deepen', branch: 'deepen' as const },
      { ...base, id: 'test.discovery.multilevel', levels: 2 },
      { ...base, id: 'test.discovery.explicit-one', levels: 1 },
    ]
    vi.spyOn(R.research, 'get').mockImplementation(id => fixtures.find(r => r.id === id) ?? originalGet(id))
    const raw = JSON.parse(serialize(newState()))
    raw.researchDiscoveries = ['r.square', null, 1, {}, ['r.hex'], 'unknown-research',
      ...fixtures.map(r => r.id), 'r.square', 'r.hex', 'r.merger']
    const restored = deserialize(JSON.stringify(raw))
    expect(restored.researchDiscoveries).toEqual(['r.square', 'test.discovery.explicit-one', 'r.hex'])
  })

  it.each([null, 42, 'r.square', {}, true])('treats a non-array discovery field as empty: %s', researchDiscoveries => {
    const raw = JSON.parse(serialize(newState()))
    expect(deserialize(JSON.stringify({ ...raw, researchDiscoveries })).researchDiscoveries).toEqual([])
  })

  it('preserves unknown forward-compatible fields while cleaning discoveries', () => {
    const raw = JSON.parse(serialize(newState()))
    raw.futureResearchData = { ids: ['future.research'], version: 3 }
    raw.extra = { futureResearchDiscoveryMetadata: { evidence: 'future-rule' } }
    raw.researchDiscoveries = ['r.square', 'future.research']
    const restored = JSON.parse(serialize(deserialize(JSON.stringify(raw))))
    expect(restored.futureResearchData).toEqual(raw.futureResearchData)
    expect(restored.extra).toEqual(raw.extra)
    expect(restored.researchDiscoveries).toEqual(['r.square'])
  })
})
