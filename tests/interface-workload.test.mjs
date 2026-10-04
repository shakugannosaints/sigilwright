import { expect, it } from 'vitest'
import { interfaceWorkload } from '../tools/audits/v3-interface-workload.mjs'

it('uses actual per-upgrade buttons and per-sky batches without discarding recorded decisions', () => {
  const run = { hours: 1, freshSave: true, chapters: [{ ward: 2, hours: 0, duration: 1 }], configurations: [], resets: [], purchases: [
    { t: 30, ward: 2, method: 'buyUpgrade', id: 'u.ink', cost: { mana: '10' }, automated: false },
    { t: 30, ward: 2, method: 'buyUpgradeN', id: 'u.ink', cost: { mana: '20' }, automated: false },
    { t: 30, ward: 2, method: 'buyUpgrade', id: 'u.condense', cost: { mana: '50' }, automated: false },
    { t: 30, ward: 2, method: 'lightStar', id: 'a', automated: false },
    { t: 30, ward: 2, method: 'lightStar', id: 'b', automated: false },
    { t: 30, ward: 2, method: 'lightStar', id: 'c', automated: false },
    { t: 60, ward: 2, method: 'buyUpgrade', id: 'u.ink', automated: true },
  ] }
  const before = JSON.stringify(run), result = interfaceWorkload(run, { a: 'I', b: 'I', c: 'II' })
  expect(result.groups).toBe(4)
  expect(result.apiDecisions.groups).toBe(4)
  expect(result.chapters[0].manualPurchases).toBe(6)
  expect(result.chapters[0].automatedPurchases).toBe(1)
  expect(result.unknownStars).toEqual([])
  expect(JSON.stringify(run)).toBe(before)
})

it('retains missing sky identities and incomplete reset evidence', () => {
  const result = interfaceWorkload({ hours: 1, purchases: [{ t: 0, ward: 1, method: 'lightStar', id: 'missing' }],
    resets: [{ t: 0, method: 'unify' }] }, {})
  expect(result.groups).toBe(1)
  expect(result.unknownStars).toEqual(['missing'])
  expect(result.resets.unclassified).toBe(1)
  expect(result.resetsClassified).toBe(false)
})
