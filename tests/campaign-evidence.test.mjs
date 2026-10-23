import { describe, expect, it } from 'vitest'
import { verifyCampaignDebit, verifyCampaignEntry, verifyCampaignSources } from '../tools/audits/campaign-evidence.mjs'

describe('fresh campaign evidence', () => {
  it('checks paid wallets while keeping enormous Decimal rounding explicit', () => {
    expect(verifyCampaignDebit({ cost:{mana:'20'}, before:{mana:'100'}, after:{mana:'80'} })[0].deltaVisible).toBe(true)
    expect(verifyCampaignDebit({ cost:{mana:'20'}, before:{mana:'1e1000'}, after:{mana:'1e1000'} })[0].deltaVisible).toBe(false)
    expect(verifyCampaignDebit({ cost:{mana:'20'}, before:{mana:'1e1000'}, after:{mana:'1e1000'} })[0].expectedDeltaVisible).toBe(false)
    expect(() => verifyCampaignDebit({ cost:{mana:'1'}, before:{mana:'1e13'}, after:{mana:'1e13'} })).toThrow('arithmetic')
    expect(() => verifyCampaignDebit({ cost:{mana:'20'}, before:{mana:'100'}, after:{mana:'100'} })).toThrow('arithmetic')
    expect(() => verifyCampaignDebit({ cost:{mana:'20'}, before:{mana:'10'}, after:{mana:'0'} })).toThrow('Unfunded')
    expect(() => verifyCampaignDebit({ cost:{mana:'20'}, before:{mana:'100'} })).toThrow('Non-finite')
  })
  it('checks the union of both source manifests against the current checkout', () => {
    const prefix = { shared: 'a', prefixOnly: 'b' }, route = { shared: 'a', routeOnly: 'c' }
    const current = { ...prefix, ...route }
    expect(verifyCampaignSources(prefix, route, current)).toEqual({ files: 3, mismatches: [] })
    expect(() => verifyCampaignSources(prefix, route, { ...current, prefixOnly: 'old' })).toThrow('prefixOnly')
    expect(() => verifyCampaignSources(prefix, route, { ...current, routeOnly: 'old' })).toThrow('routeOnly')
    expect(() => verifyCampaignSources(prefix, { ...route, shared: 'other' }, current)).toThrow('between stages')
    expect(() => verifyCampaignSources({}, route, current)).toThrow('Missing')
  })

  const prefix = { freshSave: true, priceDesign: false, termination: 'stage_stop', inputFiles: {} }
  const route = { compile: false, inputSHA256: 'save', entryWard: 3, startTime: 120, totalPlayTime: 500 }
  const save = { ward: 3, life: { playTime: 120 } }
  it('retains the paid chapter handoff and elapsed clock', () => {
    expect(() => verifyCampaignEntry(prefix, route, 'save', save)).not.toThrow()
    expect(() => verifyCampaignEntry(prefix, { ...route, startTime: 0 }, 'save', save)).toThrow('clock')
    expect(() => verifyCampaignEntry(prefix, route, 'different', save)).toThrow('handoff save')
    expect(() => verifyCampaignEntry({ ...prefix, inputFiles: { SIM_PRICE_MAP: {} } }, route, 'save', save)).toThrow('fixed prices')
  })
})
