import { createRequire } from 'node:module'
import {writeFileSync} from 'node:fs'
const { chromium } = createRequire('D:/games/sigilwright/package.json')('playwright')
const out='F:/temp/codex/sigilwright-tile-transfer-20261006-1954'
const cpu=process.env.TILE_CPU !== '0'
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:cpu?['--disable-gpu']:[]})
try {
 const page=await browser.newPage({viewport:{width:1100,height:860},deviceScaleFactor:1})
 const errors=[];page.on('pageerror',e=>errors.push(String(e)))
 await page.goto('http://127.0.0.1:5187/tests/fixtures/tile-transport.html')
 await page.waitForFunction(()=>typeof window.runTileTransport==='function')
 const transport=await page.evaluate(()=>window.runTileTransport())
 writeFileSync(`${out}/transport.json`,JSON.stringify(transport,null,2))
 if(cpu && transport.pixels.changed!==0)throw Error('Deterministic CPU raster differs')
 await page.screenshot({path:`${out}/transport.png`})
 await page.goto('http://127.0.0.1:5187/tests/fixtures/nested-interaction.html')
 await page.waitForSelector('#probe [data-state="ready"]',{timeout:30000})
 if(await page.locator('#probe canvas').count()!==1)throw Error('Missing canvas frame')
 await page.screenshot({path:`${out}/initial.png`})
 for(const label of ['current · camera','current · edit']){
  await page.getByRole('button',{name:label,exact:true}).click()
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(b=>b.disabled),{timeout:30000})
  await page.waitForSelector('#probe [data-state="ready"]',{timeout:30000})
 }
 const interaction=JSON.parse(await page.getByTestId('interaction-results').textContent())
 writeFileSync(`${out}/interaction.json`,JSON.stringify({rows:interaction,errors},null,2))
 await page.screenshot({path:`${out}/edited.png`})
 if(errors.length||interaction.some(r=>!r.ready||r.missingImageFrames>0))throw Error('Interaction failed')
 console.log(JSON.stringify({pixels:transport.pixels,interaction:interaction.map(r=>({motion:r.motion,ready:r.ready,missing:r.missingImageFrames,refineMs:r.refineMs})),errors},null,2))
}finally{await browser.close()}
