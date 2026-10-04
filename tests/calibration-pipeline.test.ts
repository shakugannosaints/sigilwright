import { describe, expect, it } from 'vitest'
import { assertTraining } from '../tools/audits/v3-calibration-pipeline.mjs'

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
