import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { simulationLoader } from 'file:///D:/games/sigilwright/tools/simulator/loader.mjs'
const Decimal=createRequire(import.meta.url)('D:/games/sigilwright/node_modules/break_eternity.js')
const root='F:/temp/codex/sigilwright-v3/automatic-unity-probe/'
const bytes=readFileSync(root+'default-sub-checkpoint.txt')
const progressBytes=readFileSync(root+'default-sub-progress.json')
const progress=JSON.parse(progressBytes)
const server=await simulationLoader()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game }=await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize }=await server.ssrLoadModule('/src/core/save/save.ts')
  const g=new Game(deserialize(bytes.toString('utf8')))
  const snapshot=progress.snapshots.find(s=>s.life.playTime===g.state.life.playTime)
  if(!snapshot)throw Error('Copied checkpoint and recorded snapshot differ')
  const errors=Object.fromEntries(Object.entries(snapshot.rates).map(([id,rate])=>{
    const old=new Decimal(rate),actual=g.rate(id)
    return [id,old.eq(actual)?0:actual.sub(old).abs().div(old.abs().max(actual.abs()).max('1e-300')).toNumber()]
  }))
  const maximum=Math.max(...Object.values(errors))
  const result={purpose:'Old missing-w child production against the same archived event',playTime:g.state.life.playTime,ward:g.state.ward,
    checkpointSha256:createHash('sha256').update(bytes).digest('hex'),progressSha256:createHash('sha256').update(progressBytes).digest('hex'),
    errors,maximum,passed:maximum<=1e-8,scope:'This actual production phase only; no universal optimality or every saved drawing claim'}
  writeFileSync(root+'default-sub-result.json',JSON.stringify(result,null,2))
  console.log(JSON.stringify(result))
  if(!result.passed)process.exitCode=1
}finally {await server.close()}
