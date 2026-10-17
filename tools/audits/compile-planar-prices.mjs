/** Freeze a completed offline quotation. Acceptance must replay these literals
 * without --compile or --training-prices; runtime never reads this report. */
import Decimal from 'break_eternity.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { simulationLoader } from '../simulator/loader.mjs'

const input=resolve(process.argv[2]),output=resolve(process.argv[3]??'src/content/economy/planar-prices.ts')
const bytes=readFileSync(input),report=JSON.parse(bytes)
if (!report.compile || !report.completed || !report.ending || report.error) throw Error('Expected completed graduation quotation')
const fixed=cost=>Object.fromEntries(Object.entries(cost).map(([currency,value])=>{
  const amount=new Decimal(value)
  if (!amount.isFinite() || !amount.gt(0)) throw Error(`Invalid bill ${currency}/${value}`)
  return [currency,amount.toPrecision(3)]
}))
const research=Object.fromEntries(Object.entries(report.costs).filter(([id])=>id.startsWith('r.')).map(([id,cost])=>[id,fixed(cost)]))
const commissions=Array.from({length:7},(_,i)=>fixed(report.costs['work.'+i]??{}))
if (commissions.some(cost=>!Object.keys(cost).length)) throw Error('Missing graduation commission')
// Preserve the campaign's nominal prerequisite-price invariant, while keeping
// every currency separate. Offline support purchases may shorten the replay.
const server=await simulationLoader({planarResearch:false}),floors=[],coloring={}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {researchPriceFloors}=await server.ssrLoadModule('/tools/audits/research-price-floors.ts')
  for(const star of R.stars.all().filter(s=>s.id.startsWith('s.paint'))){
    const quoted=report.colorCosts?.[star.id]
    if(report.quoteColors&&!quoted)throw Error(`Missing coloring quote or measured post-graduation target: ${star.id}`)
    const amount=new Decimal(quoted??star.cost)
    if(!amount.isFinite()||!amount.gt(0))throw Error(`Invalid coloring bill ${star.id}`)
    coloring[star.id]=amount.toPrecision(3)
  }
  for(const [id,bill] of Object.entries(research)){
    const r=R.research.must(id)
    r.cost={...r.cost,...bill}
    for(const [currency,base] of Object.entries(bill))r.costCurves[currency]={...r.costCurves[currency],base}
  }
  floors.push(...researchPriceFloors())
  for(const row of floors)research[row.id]={...research[row.id],[row.currency]:row.cost}

}finally{await server.close()}
const source=`/** Fixed planar campaign quotes; validated by fresh paid replays.
 * Training SHA256: ${createHash('sha256').update(bytes).digest('hex')}
 * See docs/reviews/2026-10-17/planar-color-calibration/README.md.
 * No live-income pricing, timers, or changes to already purchased rights. */
export const PLANAR_PRICES: { research:Record<string,Record<string,string>>; commissions:Record<string,string>[]; coloring:Record<string,string> } = ${JSON.stringify({research,commissions,coloring},null,2)}\n`
writeFileSync(output,source)
console.log(JSON.stringify({output,research:Object.keys(research).length,commissions:commissions.length,floors}))
