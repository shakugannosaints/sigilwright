/** Compare complete fine/fast audits; incomplete prefixes cannot certify ending accuracy. */
import { readFileSync } from 'node:fs'

const [referencePath, fastPath] = process.argv.slice(2)
if (!referencePath || !fastPath) throw new Error('Usage: node tools/simulator/compare-pacing.mjs reference.json fast.json')
const reference = JSON.parse(readFileSync(referencePath, 'utf8'))
const fast = JSON.parse(readFileSync(fastPath, 'utf8'))
const changedSources = [...new Set([...Object.keys(reference.sourceHashes ?? {}), ...Object.keys(fast.sourceHashes ?? {})])]
  .filter(p => reference.sourceHashes?.[p] !== fast.sourceHashes?.[p])
// These choices are encoded in full-audit names, including older audit records.
const policy = r => ({ ...r, skippedUpgrades: [...(r.skipUpgrades ?? [])].sort().join(','), bank: r.name.includes('bank30') ? 0.3 : r.name.includes('bank3') ? 0.03 : 0.1,
  amplifiers: !r.name.includes('noamp'), mixedSupply: !r.name.includes('plain'), allocate: r.name.includes('allocate') })
const policyKeys = ['cohort', 'peakAscend', 'starFirst', 'ascendCap', 'unityCap', 'firstAscTarget', 'investTools', 'reforgeSeconds', 'start', 'bank', 'amplifiers', 'mixedSupply', 'allocate', 'skippedUpgrades']
const changedPolicy = policyKeys.filter(k => policy(reference)[k] !== policy(fast)[k])
const missingStages = reference.stages.filter(s => !fast.stages.some(t => t.ward === s.ward)).map(s => s.ward)
const delta = (a, b) => ({ reference: a, fast: b, relativeError: Math.abs(b - a) / Math.max(a, 1 / 3600) })
const stages = reference.stages.filter(s => s.ward > 1).flatMap(s => {
  const other = fast.stages.find(t => t.ward === s.ward)
  return other ? [{ ward: s.ward, ...delta(s.hours, other.hours) }] : []
})
const ending = reference.ending && fast.ending ? delta(reference.hours, fast.hours) : null
const result = { reference: reference.name, fast: fast.name, referenceDt: reference.dt, fastDt: fast.dt,
  referenceDecideEvery: reference.decideEvery, fastDecideEvery: fast.decideEvery,
  referenceEvalEvery: reference.evalEvery ?? 300, fastEvalEvery: fast.evalEvery ?? 300,
  changedSources, changedPolicy, missingStages, stages, ending, allowedRelativeError: 0.3,
  verdict: changedSources.length || changedPolicy.length ? 'different-rules-or-policy' : !ending || missingStages.length ? 'incomplete'
    : Math.max(ending.relativeError, ...stages.map(s => s.relativeError)) <= 0.3 ? 'within-30-percent' : 'exceeds-30-percent',
  limitation: 'Measures combined tick-step, purchase/reset cadence and design-search cadence differences for this finite strategy; not a proof for every strategy or save.' }
console.log(JSON.stringify(result, null, 2))
if (result.verdict === 'exceeds-30-percent' || result.verdict === 'different-rules-or-policy') process.exitCode = 1
