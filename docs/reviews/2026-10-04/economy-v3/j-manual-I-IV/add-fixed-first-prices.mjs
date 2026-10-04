import { readFileSync,writeFileSync } from 'node:fs'
import { simulationLoader } from 'file:///D:/games/sigilwright/tools/simulator/loader.mjs'
const path='F:/temp/codex/sigilwright-v3/automatic-unity-probe/'
const rows=JSON.parse(readFileSync(path+'price-map.json'))
const server=await simulationLoader()
try {
 await server.ssrLoadModule('/src/content/index.ts')
 const { Game }=await server.ssrLoadModule('/src/core/economy/game.ts')
 const g=new Game()
 for(let i=1;i<=4;i++)rows[`r.course.1.${i}`]=[Object.fromEntries(Object.entries(g.researchCost(`r.course.1.${i}`)).map(([id,n])=>[id,n.toString()]))]
 writeFileSync(path+'price-map-with-fixed-I.json',JSON.stringify(rows,null,2))
 console.log(JSON.stringify(Object.fromEntries(Object.entries(rows).filter(([id])=>id.startsWith('r.course.1.')))))
}finally{await server.close()}
