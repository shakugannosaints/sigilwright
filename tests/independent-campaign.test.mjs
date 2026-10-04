import { describe, expect, it } from 'vitest'
import { selectIndependentCheckpoints } from '../tools/audits/v3-independent-campaign.mjs'

const fixedCampaign = () => ({ economyVersion: 3, freshSave: true, ending: true, termination: 'graduated',
  inputFiles: {}, generativeSearch: true, hours: 200,
  frozenStates: Array.from({ length: 6 }, (_, i) => ['entry', 'restored-entry', 'middle', 'late'].map((phase, p) => ({
    ward: i + 1, phase, hours: i * 30 + p, file: `fixed-ward${i + 1}-${phase}.txt`,
  }))).flat() })

describe('independent final checkpoint selection', () => {
  it('uses all eighteen actual restored states and leaves raw reset valleys available separately', () => {
    const run = fixedCampaign(), before = JSON.stringify(run), rows = selectIndependentCheckpoints(run)
    expect(rows).toHaveLength(18)
    expect(rows.map(row => row.phase)).not.toContain('entry')
    expect(rows[0].file).toBe('fixed-ward1-restored-entry.txt')
    expect(rows.at(-1).file).toBe('fixed-ward6-late.txt')
    expect(JSON.stringify(run)).toBe(before)
  })
  it.each([{ freshSave: false }, { inputFiles: { SIM_START: {} } }, { priceDesign: true }, { tuning: {} },
    { ending: false, termination: 'time_budget' }, { generativeSearch: false }])('rejects non-final campaign evidence %j', override => {
    expect(() => selectIndependentCheckpoints({ ...fixedCampaign(), ...override })).toThrow('unfunded new save')
  })
  it('rejects missing and duplicate stages instead of substituting an hourly sample', () => {
    const run = fixedCampaign(); run.frozenStates = run.frozenStates.filter(row => row.ward !== 6 || row.phase !== 'late')
    expect(() => selectIndependentCheckpoints(run)).toThrow('6/late')
    const duplicate = fixedCampaign(); duplicate.frozenStates.push({ ...duplicate.frozenStates[1] })
    expect(() => selectIndependentCheckpoints(duplicate)).toThrow('1/restored-entry')
  })
  it('rejects shared files, paths outside the campaign and reversed stage times', () => {
    const shared = fixedCampaign(); shared.frozenStates[2].file = shared.frozenStates[1].file
    expect(() => selectIndependentCheckpoints(shared)).toThrow('reused')
    const outside = fixedCampaign(); outside.frozenStates[1].file = '../other.txt'
    expect(() => selectIndependentCheckpoints(outside)).toThrow('identity')
    const reversed = fixedCampaign(); reversed.frozenStates[2].hours = 0
    expect(() => selectIndependentCheckpoints(reversed)).toThrow('chronology')
  })
})
