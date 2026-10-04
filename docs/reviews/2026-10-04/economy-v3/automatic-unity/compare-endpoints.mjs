import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { simulationLoader } from 'file:///D:/games/sigilwright/tools/simulator/loader.mjs'
const root='F:/temp/codex/sigilwright-v3/automatic-unity-probe'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const server=await simulationLoader()
try {
 await server.ssrLoadModule('/src/content/index.ts')
 const { Game }=await server.ssrLoadModule('/src/core/economy/game.ts')
 const { deserialize }=await server.ssrLoadModule('/src/core/save/save.ts')
 const startBytes=readFileSync(`${root}/start.txt`), start=deserialize(startBytes.toString())
 const mapBytes=readFileSync(`${root}/price-map.json`), map=JSON.parse(mapBytes)
 const rows=[]
 for(const label of ['automatic-off','automatic-on','automatic-on-recovery','automatic-on-crown']) {
  const bytes=readFileSync(`${root}/${label}.json`), r=JSON.parse(bytes)
  const stateBytes=readFileSync(`${root}/${label}-final.txt`), g=new Game(deserialize(stateBytes.toString()))
  const levels=Object.fromEntries(Object.entries(g.state.researchLv).filter(([id])=>/^r\.course\.5\./.test(id)))
  const purchases=r.purchases.filter(p=>/^r\.course\.5\./.test(p.id))
  const uncovered=purchases.filter(p=>!map[p.id]?.[p.level-1])
  rows.push({ label, hours:g.state.life.playTime/3600, duration:(g.state.life.playTime-start.life.playTime)/3600,
   courseLevels:levels, coursesPurchased:Object.values(levels).reduce((a,b)=>a+b,0)-Object.entries(start.researchLv).filter(([id])=>/^r\.course\.5\./.test(id)).reduce((a,[,b])=>a+b,0),
   automaticUnity:r.resets.filter(v=>v.method==='unify'&&v.automated).length,
   manualUnity:r.resets.filter(v=>v.method==='unify'&&!v.automated).length,
   laws:Object.fromEntries(Object.entries(g.state.upgrades).filter(([id])=>id.startsWith('u.law.'))),
   rate:g.rate('mana').toString(),target:g.state.automation.target,uncovered,
   inputHashes:{run:digest(bytes),final:digest(stateBytes)},sourceHashes:r.sourceHashes,
   lastHourlySnapshot:r.snapshots.at(-1).hours,
   boundary:'Unfunded local replay of one actual V-entry checkpoint, not a fresh campaign. Hourly snapshot is not the endpoint.'})
 }
 const out={ startHours:start.life.playTime/3600,startHash:digest(startBytes),priceMapHash:digest(mapBytes),priceGroups:Object.keys(map).length,rows }
 writeFileSync(`${root}/comparison.json`,JSON.stringify(out,null,2))
 console.log(JSON.stringify({startHours:out.startHours,rows:rows.map(({sourceHashes,...row})=>row)},null,2))
}finally{await server.close()}
