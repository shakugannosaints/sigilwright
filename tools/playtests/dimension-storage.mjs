import { chromium } from 'playwright'
import { mkdir,writeFile } from 'node:fs/promises'
import path from 'node:path'
const base=process.argv[2]??'http://127.0.0.1:5187',out=process.argv[3]??'F:/temp/codex/dimension-storage'
await mkdir(out,{recursive:true});process.env.TEMP=out;process.env.TMP=out
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=swiftshader']})
try {
  const context=await browser.newContext(),page=await context.newPage()
  await page.goto(`${base}/tests/fixtures/dimension.html`);await page.waitForFunction(()=>window.dimensionFixture?.studio.getState().solveReady)
  const results=await page.evaluate(async()=>{
    const {serialize}=await import('/src/core/save/save.ts'),{createSaveLoader}=await import('/src/ui/saveLoader.ts'),{readRetiredBackups}=await import('/src/core/save/retiredBackup.ts')
    const {captureShare}=await import('/src/ui/share/source.ts'),{exportShareCode,artworkSvg,shareColors}=await import('/src/ui/share/export.tsx'),{renderAlbumArtwork}=await import('/src/ui/album/artwork.tsx'),{shareStyle}=await import('/src/ui/share/presentation.tsx')
    const g=dimensionFixture.game(),raw=JSON.parse(serialize(g.state));raw.schema=13;raw.flags['ink.0']=1
    const old=JSON.stringify(raw),loader=createSaveLoader(),state=await loader.read(old),again=await loader.read(old);loader.dispose()
    const records=await readRetiredBackups()
    if(records.length!==1||records[0].raw!==old||state.research.length||state.res.mana.gt(0)||JSON.stringify(state.designOrder)!==JSON.stringify(again.designOrder))throw Error('backup or migration mismatch')
    const failing={...raw,created:raw.created-1},native=indexedDB.open
    indexedDB.open=function(name,...args){if(name==='sigilwright.retired-stage-backups.v1')throw Error('simulated backup failure');return native.call(this,name,...args)}
    let blocked=false
    try{const loader=createSaveLoader();try{await loader.read(JSON.stringify(failing))}finally{loader.dispose()}}catch{blocked=true}finally{indexedDB.open=native}
    if(!blocked)throw Error('migration proceeded after backup failure')
    const source=captureShare(g.state,{designId:dimensionFixture.studio.getState().designId}),style=shareStyle('sigil')
    const code=await exportShareCode(source.bundle),svg=artworkSvg(source.art,640,style),bitmap=await renderAlbumArtwork(source.art,640,shareColors(style))
    if(!code.startsWith('SWDP2.')||!svg.includes('<path')||!bitmap.href.startsWith('data:image/png'))throw Error('mixed-dimension export failed')
    return {backupCount:records.length,exactBytes:true,blockedOnBackupFailure:blocked,migrationIdempotent:true,designs:state.designOrder.length,svg,png:bitmap.href,codeLength:code.length}
  })
  await writeFile(path.join(out,'spatial.svg'),results.svg);await writeFile(path.join(out,'spatial.png'),Buffer.from(results.png.split(',')[1],'base64'))
  delete results.svg;delete results.png;await writeFile(path.join(out,'storage.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results))
  await context.close()
}finally{await browser.close()}
