/** Cold canonical verification of a fixed-price, genuinely paid campaign replay.
 * node tools/audits/verify-planar-color-replay.mjs REPORT [CHECKPOINT=graduated] */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { simulationLoader } from '../simulator/loader.mjs'

const path=resolve(process.argv[2]),label=process.argv[3]??'graduated',report=JSON.parse(readFileSync(path,'utf8'))
assert(report.completed&&report.ending&&!report.error,'Campaign must graduate')
assert(!report.compile&&!report.quoteColors&&!report.probeSeals&&!report.trainingPrices,'Acceptance forbids diagnostic pricing and growth probes')
for(const [path,hash] of Object.entries(report.sourceSHA256))
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),hash,`Source changed: ${path}`)
assert.equal(createHash('sha256').update(readFileSync(report.input)).digest('hex'),report.inputSHA256,'Chapter-entry bytes changed')
const checkpoint=report.checkpoints.find(c=>c.label===label)
assert(checkpoint,`Missing checkpoint ${label}`)
const server=await simulationLoader()
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const g=new Game(deserialize(gunzipSync(readFileSync(join(dirname(path),label+'.txt.gz'))).toString()))
  const actual=g.rate('mana')
  assert(calibrationRelativeError(actual,new Decimal(checkpoint.rates.mana))<=1e-9,'Canonical Mana differs from compact calibration')
  let maxError=0
  for(const [currency,expected] of Object.entries(independentProduction(g))){
    const error=calibrationRelativeError(g.rate(currency),expected)
    assert(error<=1e-9,`Independent delivery differs: ${currency}/${error}`)
    maxError=Math.max(error,maxError)
  }
  const purchases=report.events.filter(e=>e.kind==='paint-purchase')
  assert(purchases.every(e=>e.ward>=4),'New coloring bought before chapter IV')
  for(const e of purchases)assert.equal(e.cost,g.starCost(e.id).toString(),`Paid receipt differs: ${e.id}`)
  const preGraduation=R.stars.all().filter(s=>s.id.startsWith('s.paint')&&s.requiresFlag!=='ending')
  assert(preGraduation.every(s=>g.state.starHistory.includes(s.id)),'Missing paid pre-graduation coloring')
  const last=report.checkpoints.find(c=>c.label==='graduated')
  assert(!last.stars.some(id=>R.stars.must(id).requiresFlag==='ending'),'Graduation contains post-graduation first purchases')
  console.log(JSON.stringify({report:path,checkpoint:label,canonicalMana:actual.toString(),maxIndependentError:maxError,
    colorPurchases:purchases.length,preGraduationColors:preGraduation.length,ending:report.ending,post:report.post?.completed??null}))
}finally{await server.close()}
