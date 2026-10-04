import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const [beforePath, afterPath, output] = process.argv.slice(2)
const beforeBytes = readFileSync(beforePath), afterBytes = readFileSync(afterPath)
const before = JSON.parse(beforeBytes), after = JSON.parse(afterBytes)
const sha = x => createHash('sha256').update(x).digest('hex')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const pricesHash = r => r.priceMap ? sha(readFileSync(r.priceMap)) : null
const sections = ['hours', 'ending', 'termination', 'chapters', 'transitions', 'purchases', 'valuablePurchases',
  'growthPurchases', 'resets', 'capabilities', 'events', 'constructionSet', 'final'].map(key => ({
    key, identical: same(before[key], after[key]), beforeCount: before[key]?.length, afterCount: after[key]?.length,
  }))
const economicSamples = r => r.snapshots.map(s => ({hours:s.hours,ward:s.ward,resources:s.resources,rates:s.rates,eventState:s.eventState}))
sections.push({key:'economicSnapshots', identical:same(economicSamples(before),economicSamples(after))})
const result = { boundary: 'One-hour actual-state differential performance probe. Not a new-save campaign or graduation acceptance.',
  before: { path:beforePath, sha256:sha(beforeBytes), wallSeconds:before.wallSeconds },
  after: { path:afterPath, sha256:sha(afterBytes), wallSeconds:after.wallSeconds },
  speedup: before.wallSeconds / after.wallSeconds,
  sourceChanges: Object.keys(after.sourceHashes).filter(p=>before.sourceHashes[p]!==after.sourceHashes[p]),
  sameParameters: same(before.strategy,after.strategy) && before.dt===after.dt && pricesHash(before)===pricesHash(after) && before.priceDesign===after.priceDesign,
  sections, passed: sections.every(s=>s.identical),
}
writeFileSync(output,JSON.stringify(result,null,2)); console.log(JSON.stringify(result,null,2))
if(!result.passed || !result.sameParameters)process.exitCode=1
