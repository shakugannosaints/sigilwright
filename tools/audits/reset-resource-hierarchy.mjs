/** Verify actual recorded normal resets, including spent/prepaid lower production.
 * node tools/audits/reset-resource-hierarchy.mjs OUTPUT.json REPORT.json[.gz]...
 */
import Decimal from 'break_eternity.js'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'

const [output, ...paths] = process.argv.slice(2)
if (!output || !paths.length) throw Error('Expected output and reset reports')
const D = value => new Decimal(value), runs = []
for (const path of paths) {
  const bytes = readFileSync(path)
  const report = JSON.parse((path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString())
  const records = report.events.filter(e => ['reforge', 'ascend', 'unity'].includes(e.kind))
  let minDustPerCrown, minCrownPerSeal, prepaidDustSamples = 0, prepaidCrownSamples = 0
  const keepMinimum = (previous, ratio, e) => !previous || ratio.lt(previous.ratio)
    ? { ratio: ratio.toString(), kind: e.kind, t: e.t, ward: e.ward } : previous
  for (const e of records) {
    const dust = D(e.preview.dust), crown = D(e.preview.crown), seal = D(e.preview.seal)
    const dustInput = D(e.ledger.dustCycle).add(dust), crownInput = D(e.ledger.crownCycle).add(crown)
    if (crown.gt(0)) {
      const ratio = dustInput.div(crown)
      if (ratio.lt(report.prestigeRules.crownDiv)) throw Error(`Crown hierarchy violated: ${path}/${e.t}`)
      minDustPerCrown = keepMinimum(minDustPerCrown, ratio, e)
      if (dust.lt(crown)) prepaidDustSamples++
    }
    if (seal.gt(0)) {
      const ratio = crownInput.div(seal)
      if (ratio.lt(report.prestigeRules.sealDiv)) throw Error(`Seal hierarchy violated: ${path}/${e.t}`)
      minCrownPerSeal = keepMinimum(minCrownPerSeal, ratio, e)
      if (crown.lt(seal)) prepaidCrownSamples++
    }
  }
  const lifetime = []
  for (const label of ['entry', ...report.checkpoints.map(c => c.label)]) {
    const checkpoint = join(dirname(path), `${label}.txt.gz`)
    if (!existsSync(checkpoint)) continue
    const state = JSON.parse(gunzipSync(readFileSync(checkpoint)).toString())
    const dust = D(state.life.stardustTotal), crown = D(state.life.crownTotal), seal = D(state.life.sealTotal)
    const dustPerCrown = crown.gt(0) ? dust.div(crown) : undefined
    const crownPerSeal = seal.gt(0) ? crown.div(seal) : undefined
    if (dustPerCrown?.lt(report.prestigeRules.crownDiv) || crownPerSeal?.lt(report.prestigeRules.sealDiv))
      throw Error(`Lifetime hierarchy violated: ${checkpoint}`)
    lifetime.push({ label, dust: dust.toString(), crown: crown.toString(), seal: seal.toString(),
      dustPerCrown: dustPerCrown?.toString(), crownPerSeal: crownPerSeal?.toString() })
  }
  runs.push({ path, strategy: report.strategyName, resets: records.length, minDustPerCrown, minCrownPerSeal,
    prepaidDustSamples, prepaidCrownSamples, lifetime, rules: report.prestigeRules })
}
writeFileSync(output, JSON.stringify({ method: 'Production input/payout ratios at the same recorded progress; wallets and already claimed lower payouts are not production inputs.', runs }, null, 2) + '\n')
console.log(JSON.stringify(runs))
