import assert from 'node:assert/strict'
import Decimal from 'break_eternity.js'

/** Decimal wallets can absorb a bill below their precision. Check the actual
 * subtraction semantics and report whether the debit itself is representable. */
export function verifyCampaignDebit(receipt) {
  assert.ok(receipt.cost && Object.keys(receipt.cost).length, 'Missing payment cost')
  return Object.entries(receipt.cost).map(([currency, value]) => {
    const cost = new Decimal(value), before = new Decimal(receipt.before?.[currency] ?? NaN)
    const after = new Decimal(receipt.after?.[currency] ?? NaN), expected = before.sub(cost)
    assert.ok(cost.isFinite() && cost.gte(0) && before.isFinite() && after.isFinite(), `Non-finite payment: ${currency}`)
    assert.ok(before.gte(cost) && after.gte(0), `Unfunded payment: ${currency}`)
    const relativeError = after.sub(expected).abs().div(expected.abs().max(1)).toNumber()
    assert.ok(after.eq(expected), `Payment arithmetic differs: ${currency}`)
    return { currency, relativeError, deltaVisible: !before.eq(after), expectedDeltaVisible: !before.eq(expected) }
  })
}

/** Both campaign stages must describe the same current source, including files
 * recorded by only one stage. This also validates archived summarize-only runs. */
export function verifyCampaignSources(prefix, route, current) {
  assert.ok(Object.keys(prefix).length && Object.keys(route).length, 'Missing campaign source fingerprints')
  const paths = [...new Set([...Object.keys(prefix), ...Object.keys(route)])].sort()
  for (const path of paths) {
    if (prefix[path] && route[path]) assert.equal(prefix[path], route[path], `Campaign source changed between stages: ${path}`)
    assert.equal(current[path], prefix[path] ?? route[path], `Campaign source differs from current checkout: ${path}`)
  }
  return { files: paths.length, mismatches: [] }
}

/** The complete route starts from the actual fresh prefix and retains its clock. */
export function verifyCampaignEntry(prefix, route, inputHash, prefixSave) {
  assert.equal(prefix.freshSave, true)
  assert.equal(prefix.priceDesign, false)
  assert.equal(prefix.termination, 'stage_stop')
  assert.deepEqual(Object.keys(prefix.inputFiles ?? {}), [], 'Fresh campaign requires default fixed prices and an unfunded new save')
  assert.equal(route.compile, false)
  assert.equal(route.inputSHA256, inputHash, 'Campaign handoff save changed')
  assert.equal(route.entryWard, prefixSave.ward, 'Campaign entry chapter differs')
  assert.equal(route.startTime, prefixSave.life.playTime, 'Campaign handoff clock differs')
  assert.ok(route.totalPlayTime >= route.startTime, 'Campaign clock must advance')
}
