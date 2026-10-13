import { chromium } from 'playwright'
import { mkdir,writeFile } from 'node:fs/promises'
import path from 'node:path'
const base=process.argv[2]??'http://127.0.0.1:5187',out=process.argv[3]??'F:/temp/codex/dimension-storage'
await mkdir(out,{recursive:true});process.env.TEMP='F:/temp/codex/dimension-v2';process.env.TMP=process.env.TEMP
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--use-angle=swiftshader']})
try {
  const context=await browser.newContext(),page=await context.newPage()
  await page.goto(`${base}/tests/fixtures/dimension.html`);await page.waitForFunction(()=>window.dimensionFixture?.studio.getState().solveReady)
  const results=await page.evaluate(async()=>{
    const {serialize}=await import('/src/core/save/save.ts'),{createSaveLoader}=await import('/src/ui/saveLoader.ts'),{readRetiredBackups}=await import('/src/core/save/retiredBackup.ts')
    const {captureShare}=await import('/src/ui/share/source.ts'),{exportShareCode,artworkSvg,shareColors}=await import('/src/ui/share/export.tsx'),{renderAlbumArtwork}=await import('/src/ui/album/artwork.tsx'),{shareStyle}=await import('/src/ui/share/presentation.tsx')
    const {addSpatial}=await import('/src/core/spatial/ops.ts'),{emptySpatialDoc}=await import('/src/core/spatial/types.ts')
    const g=dimensionFixture.game(),raw=JSON.parse(serialize(g.state));raw.schema=13;raw.flags['ink.0']=1
    const sourceId=g.state.designOrder[0]
    let draft=addSpatial(emptySpatialDoc(),'plane',{x:0,y:0,z:0,rx:0,ry:0,rz:0})
    draft={...draft,spatial:{...draft.spatial,workPlaneId:'v1'}}
    draft=addSpatial(draft,'planar',{x:0,y:0,z:0,scale:.2,did:Number(sourceId.slice(1))})
    raw.studioDraft={designId:sourceId,name:'绑定草稿',doc:draft};raw.studioDrafts={'3':raw.studioDraft}
    const old=JSON.stringify(raw),loader=createSaveLoader(),state=await loader.read(old),again=await loader.read(old);loader.dispose()
    const records=await readRetiredBackups()
    const recovered=Object.values(state.designs).find(d=>d.name==='绑定草稿 · 草稿')
    if(!recovered||JSON.stringify(recovered.doc)!==JSON.stringify(draft))throw Error('framed draft source references changed')
    if(records.length!==1||records[0].raw!==old||!state.flags.ending||state.research.some(id=>id.startsWith('r.dimension.'))||state.res.mana.gt(0)||JSON.stringify(state.designOrder)!==JSON.stringify(again.designOrder))throw Error('backup or migration mismatch')
    const failing={...raw,created:raw.created-1},native=indexedDB.open
    indexedDB.open=function(name,...args){if(name==='sigilwright.retired-stage-backups.v1')throw Error('simulated backup failure');return native.call(this,name,...args)}
    let blocked=false
    try{const loader=createSaveLoader();try{await loader.read(JSON.stringify(failing))}finally{loader.dispose()}}catch{blocked=true}finally{indexedDB.open=native}
    if(!blocked)throw Error('migration proceeded after backup failure')
    const source=captureShare(g.state,{designId:dimensionFixture.studio.getState().designId}),style=shareStyle('sigil')
    const code=await exportShareCode(source.bundle),svg=artworkSvg(source.art,640,style),bitmap=await renderAlbumArtwork(source.art,640,shareColors(style))
    if(!code.startsWith('SWDP2.')||!svg.includes('<path')||!bitmap.href.startsWith('data:image/png'))throw Error('mixed-dimension export failed')
    return {backupCount:records.length,exactBytes:true,blockedOnBackupFailure:blocked,migrationIdempotent:true,framedDraftReferences:true,designs:state.designOrder.length,svg,png:bitmap.href,codeLength:code.length}
  })
  await writeFile(path.join(out,'spatial.svg'),results.svg);await writeFile(path.join(out,'spatial.png'),Buffer.from(results.png.split(',')[1],'base64'))
  delete results.svg;delete results.png;await writeFile(path.join(out,'storage.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results))
  await context.close()
}finally{await browser.close()}
