import { describe, expect, it } from 'vitest'
import { assertCacheReplay, assertPeakReplay, assertTraining } from '../tools/audits/v3-calibration-pipeline.mjs'

const input = { inputs: { 'start.txt': { sha256: 'start', bytes: 100 }, 'price-prefix.json': { sha256: 'prices', bytes: 200 } } }
const completed = () => ({ ending: true, termination: 'graduated', economyVersion: 3, freshSave: false, priceDesign: true,
  tuning: null, generativeSearch: true, priceProfile: [1, 16, 24, 24, 48, 24],
  inputFiles: { SIM_START: input.inputs['start.txt'], SIM_PRICE_MAP: input.inputs['price-prefix.json'] },
  final: { album: Array.from({ length: 7 }, (_, slot) => ({ slot, stage: 3 })),
    flags: Object.fromEntries(Array.from({ length: 7 }, (_, slot) => [1, 2, 3].map(stage => [`album.${slot}.${stage}`, 1])).flat()) } })

describe('fixed calibration graduation gate', () => {
  it('accepts actual completed training with matching provenance', () => {
    expect(() => assertTraining(completed(), input)).not.toThrow()
  })
  it('rejects budget exhaustion and seeded or unexpected inputs', () => {
    expect(() => assertTraining({ ...completed(), ending: false, termination: 'time_budget' }, input)).toThrow('not actually graduated')
    expect(() => assertTraining({ ...completed(), tuning: {} }, input)).toThrow('not actually graduated')
    const changed = completed(); changed.inputFiles.SIM_START = { sha256: 'wrong', bytes: 100 }
    expect(() => assertTraining(changed, input)).toThrow('input changed')
    expect(() => assertTraining({ ...completed(), inputFiles: { ...completed().inputFiles, SIM_TUNING: {} } }, input)).toThrow('Unexpected training inputs')
  })
  it('rejects a missing work or one unearned intermediate reward', () => {
    const missingWork = completed(); missingWork.final.album.pop()
    expect(() => assertTraining(missingWork, input)).toThrow('work recognition')
    const missingReward = completed(); delete missingReward.final.flags['album.6.2']
    expect(() => assertTraining(missingReward, input)).toThrow('work recognition')
  })
})

const cachePaths = ['src/core/economy/game.ts', 'src/core/economy/types.ts', 'src/core/sigil/analyze.ts', 'src/content/rules/chapter2.ts']
const replay = () => ({
  economyVersion: 3, freshSave: false, priceDesign: false, tuning: null, generativeSearch: true, cohort: 'skilled',
  dt: 30, maxHours: 1 / 60, termination: 'time_budget', strategy: { decisionSeconds: 30 },
  inputFiles: { SIM_START: { sha256: 'entry', bytes: 100 }, SIM_PRICE_MAP: { sha256: 'prices', bytes: 200 } },
  priceProfile: [1, 16, 24, 24, 48, 24], inputPriceProfile: [1, 16, 24, 24, 48, 24], pacingTarget: { durationPolicy: 'reference' },
  hours: 138 + 1 / 60, ending: false, chapters: {}, transitions: [], snapshots: [{ mana: '1e400' }], purchases: [{ t: 30 }],
  valuablePurchases: [], growthPurchases: [], resets: [], capabilities: [], events: [], constructionSet: [],
  final: { mana: '1e400' }, operationCounts: {}, actions: {}, configurations: [], unavailableMechanisms: [],
  sourceHashes: Object.fromEntries([...cachePaths, 'src/core/number.ts', 'tools/simulator/strategy.mjs'].map(path => [path, 'old'])),
})
const cacheEvidence = () => {
  const before = replay(), after = replay()
  for (const path of cachePaths) after.sourceHashes[path] = 'new'
  return { before, after, training: { ...before.sourceHashes }, current: { ...after.sourceHashes } }
}
describe('reviewed cache replay gate', () => {
  it('accepts exact delivery, operations and source-byte pairs', () => {
    const e = cacheEvidence()
    expect(Object.keys(assertCacheReplay(e.before, e.after, e.training, e.current))).toHaveLength(4)
  })
  it('rejects even one changed snapshot or purchase', () => {
    const e = cacheEvidence(); e.after.snapshots[0].mana = '1e401'
    expect(() => assertCacheReplay(e.before, e.after, e.training, e.current)).toThrow('differs: snapshots')
    const p = cacheEvidence(); p.after.purchases[0].t = 60
    expect(() => assertCacheReplay(p.before, p.after, p.training, p.current)).toThrow('differs: purchases')
  })
  it('rejects different input bytes and decision opportunities', () => {
    const e = cacheEvidence(); e.after.inputFiles.SIM_START.sha256 = 'another-entry'
    expect(() => assertCacheReplay(e.before, e.after, e.training, e.current)).toThrow('differs: inputFiles')
    const p = cacheEvidence(); p.after.strategy.decisionSeconds = 60
    expect(() => assertCacheReplay(p.before, p.after, p.training, p.current)).toThrow('differs: strategy')
  })
  it('rejects unrelated code or any later source drift', () => {
    const e = cacheEvidence(); e.after.sourceHashes['src/core/number.ts'] = 'changed'
    expect(() => assertCacheReplay(e.before, e.after, e.training, e.current)).toThrow('source changes')
    const p = cacheEvidence(); p.current[cachePaths[0]] = 'later-edit'
    expect(() => assertCacheReplay(p.before, p.after, p.training, p.current)).toThrow('Current source differs')
    const q = cacheEvidence(); q.training[cachePaths[0]] = 'different-baseline'
    expect(() => assertCacheReplay(q.before, q.after, q.training, q.current)).toThrow('Training source differs')
    const guide = cacheEvidence(); guide.current['src/content/guide.ts'] = 'later-guide'
    expect(() => assertCacheReplay(guide.before, guide.after, guide.training, guide.current)).toThrow('Current source differs')
  })
  it('requires all economic fields and the actual bounded replay', () => {
    const e = cacheEvidence(); delete (e.before as Partial<typeof e.before>).growthPurchases
    expect(() => assertCacheReplay(e.before, e.after, e.training, e.current)).toThrow('differs: growthPurchases')
    const p = cacheEvidence(); p.after.generativeSearch = false
    expect(() => assertCacheReplay(p.before, p.after, p.training, p.current)).toThrow('replay boundary')
  })
})

describe('reviewed Decimal reset-peak replay gate', () => {
  const peakEvidence = () => {
    const e = cacheEvidence()
    for (const path of ['src/core/economy/reset.ts', 'src/core/save/save.ts', 'src/content/economy/chapter2.ts']) {
      e.before.sourceHashes[path] = 'old'; e.after.sourceHashes[path] = 'new'
      e.training[path] = 'old'; e.current[path] = 'new'
    }
    return e
  }
  it('accepts only the exact seven reviewed source-byte pairs with unchanged ordinary outcomes', () => {
    const e = peakEvidence()
    expect(Object.keys(assertPeakReplay(e.before, e.after, e.training, e.current))).toHaveLength(7)
    expect(() => assertCacheReplay(e.before, e.after, e.training, e.current)).toThrow('source changes')
  })
  it('rejects a changed rate observation, input, or source beyond the reviewed representation change', () => {
    const e = peakEvidence(); e.after.final.mana = '1e401'
    expect(() => assertPeakReplay(e.before, e.after, e.training, e.current)).toThrow('differs: final')
    const source = peakEvidence(); source.after.sourceHashes['src/core/number.ts'] = 'unreviewed'
    expect(() => assertPeakReplay(source.before, source.after, source.training, source.current)).toThrow('source changes')
    const later = peakEvidence(); later.current['src/core/economy/reset.ts'] = 'later-edit'
    expect(() => assertPeakReplay(later.before, later.after, later.training, later.current)).toThrow('Current source differs')
  })
})
