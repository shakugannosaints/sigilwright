/** Fresh, fixed-price paid campaign, followed by receipt/provenance checks.
 * node tools/audits/amplifier-campaign.mjs OUTPUT ordinary|skilled [--color-purchases=staged|affordable] [--summarize-only] [--timeout-ms=7200000]
 * Economic simulation time excludes drawing/decision time; not a speedrun.
 * No compile, quote, max-research or resource-grant paths are used. */
import { readFileSync, writeFileSync, mkdirSync, openSync, closeSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import Decimal from 'break_eternity.js'
import { verifyCampaignDebit, verifyCampaignEntry, verifyCampaignSources } from './campaign-evidence.mjs'

const out = resolve(process.argv[2]), cohort = process.argv[3] ?? 'ordinary'
const summarizeOnly = process.argv.includes('--summarize-only')
const colorPolicy = process.argv.find(arg => arg.startsWith('--color-purchases='))?.slice('--color-purchases='.length)
assert.ok(colorPolicy === undefined || ['staged', 'affordable'].includes(colorPolicy), 'Choose staged or affordable color purchases')
// Full currency-scored layout search can exceed the old half-hour wall budget.
// This limit bounds the process only; the economic simulation clock is separate.
const timeoutMs = Number(process.argv.find(arg => arg.startsWith('--timeout-ms='))?.slice('--timeout-ms='.length) ?? 7200000)
assert.ok(Number.isFinite(timeoutMs) && timeoutMs > 0, 'timeout-ms must be positive and finite')
assert.ok(['ordinary', 'skilled'].includes(cohort))
mkdirSync(out, { recursive: true })
const env = { ...process.env }
for (const key of Object.keys(env)) if (key.startsWith('SIM_')) delete env[key]
Object.assign(env, { SIM_OUT: join(out, 'prefix'), SIM_LABEL: cohort, SIM_DT: '5', SIM_HOURS: '8',
  SIM_STOP_WARD: '3', SIM_GENERATIVE: '0', SIM_AMP_STRUCTURES: '1' })
const run = (script, args, label) => {
  const fd = openSync(join(out, label + '.log'), 'w')
  const result = spawnSync(process.execPath, [script, ...args], { env, stdio: ['ignore', fd, fd], timeout: timeoutMs })
  closeSync(fd)
  assert.equal(result.status, 0, `${label}: ${result.error ?? result.signal ?? result.status}; see log`)
}
if (!summarizeOnly) run('tools/simulator/calibrate.mjs', [cohort], 'prefix')
const prefix = JSON.parse(readFileSync(join(out, 'prefix', `${cohort}.json`)))
const entry = join(out, 'prefix', `${cohort}-final.txt`)
assert.equal(prefix.freshSave, true)
assert.equal(prefix.priceDesign, false)
assert.equal(prefix.termination, 'stage_stop')
if (!summarizeOnly) run('tools/audits/subarray-route-v5.mjs', [join(out, 'route'), `--start=${entry}`, `--strategy=${cohort}`,
  '--purchases=adaptive', '--progression=required', '--deepening=affordable', '--designs=adaptive',
  '--colors=on', `--color-purchases=${colorPolicy ?? 'staged'}`, '--amplifier-structures', '--structure-study=open', '--child'], 'route')
const route = JSON.parse(readFileSync(join(out, 'route', 'result.json')))
if (colorPolicy !== undefined) assert.equal(route.colorPurchases, colorPolicy, 'Recorded color purchase policy differs')
assert.equal(route.completed, true)
assert.equal(route.ending, true)
verifyCampaignEntry(prefix, route, createHash('sha256').update(readFileSync(entry)).digest('hex'), JSON.parse(readFileSync(entry)))
const currentHashes = Object.fromEntries([...new Set([...Object.keys(prefix.sourceHashes), ...Object.keys(route.sourceSHA256)])]
  .map(path => [path, createHash('sha256').update(readFileSync(resolve(path))).digest('hex')]))
const sourceVerification = verifyCampaignSources(prefix.sourceHashes, route.sourceSHA256, currentHashes)
assert.ok(route.leyStudy?.purchases.length, 'Paid ley progression is required')
for (const receipt of route.leyStudy.purchases) verifyCampaignDebit(receipt)
const commissions = route.events.filter(e => e.kind === 'commission')
assert.equal(commissions.length, 7, 'Seven paid final works are required')
for (const receipt of commissions) verifyCampaignDebit(receipt)
const ids = ['wheel', 'petals', 'tangent', 'align', 'outlets'].map(id => `r.amp.${id}`)
const receipts = [
  ...prefix.purchases.filter(p => ids.includes(p.id)).map(p => ({
    id: p.id, level: p.level, ward: p.ward, t: p.t, cost: p.cost,
    wait: Object.entries(p.cost).every(([currency, cost]) => new Decimal(p.stocks[currency]).gte(cost)) ? 0 : null,
    fromZero: null, source: 'prefix', label: 'campaign decisions at 30-second intervals',
  })),
  ...route.structureStudy.purchases.map(p => ({
    id: p.id, level: p.level, ward: p.ward, t: p.paidAt, cost: p.cost, rate: p.rate,
    wait: p.seconds, fromZero: p.fromZero, source: 'route', label: p.label,
  })),
].sort((a, b) => a.t - b.t)
for (const id of ids) {
  assert.equal(route.structureStudy.finalLevels[id], 5, `${id} did not reach level 5 in the campaign`)
  assert.deepEqual(receipts.filter(p => p.id === id).map(p => p.level), [1, 2, 3, 4, 5], `${id}: incomplete paid receipts`)
}
const summary = {
  cohort, completed: true, ending: true, totalSeconds: route.totalPlayTime,
  sourceMismatches: sourceVerification.mismatches, sourceFilesVerified: sourceVerification.files, inputSHA256: route.inputSHA256,
  chapters: [...prefix.chapters.map(({ward,hours})=>({ward,hours})),
    ...route.events.filter(e => e.kind === 'chapter-entry').map(e => ({ ward: e.ward, hours: e.t / 3600 }))],
  policy: { prefix: 'fresh runSim, 5-second ticks, 30-second decisions, known constructions',
    colorPurchases: route.colorPurchases,
    route: `adaptive paid investments and resets, ${route.colorPurchases} color purchases, ley study, finite currency-scored ley layouts, required campaign, any ready structure grade whose frozen ETA is <= 600 seconds`,
    ordinary: 'up to 12 references per branch and 6/8/12-circle amplifier families',
    skilled: '24/30 references and additional 16/24/32-circle amplifier families',
    drawingAndDecisionSeconds: 0, grants: false, minFundingTickSeconds: .5 },
  receipts, structureStudySeconds: receipts.reduce((sum, p) => sum + (p.wait ?? 0), 0),
  finalLevels: route.structureStudy.finalLevels,
  leyStudy: { policy: route.leyStudy.policy, purchases: route.leyStudy.purchases, final: route.leyStudy.final, usage: route.leyStudy.usage },
  commissions,
  longestFundingWaits: route.events.filter(e => e.kind === 'fund').sort((a, b) => b.seconds - a.seconds).slice(0, 12)
    .map(({ label, currency, seconds, advanced, t, ward }) => ({ label, currency, seconds, advanced, t, ward })),
  maxIndependentDeliveryError: Math.max(...route.checkpoints.flatMap(c => Object.values(c.errors))),
  files: { prefix: 'prefix/' + cohort + '.json', route: 'route/result.json', final: 'route/graduated.txt.gz' },
}
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify({ cohort, hours: summary.totalSeconds / 3600, studyMinutes: summary.structureStudySeconds / 60,
  receipts: receipts.length, maxIndependentDeliveryError: summary.maxIndependentDeliveryError }))
