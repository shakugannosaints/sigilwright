import {createServer} from 'vite';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const binary=process.argv[2];if(!binary)throw new Error('Pass the release sigil-tools executable');
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null}});
try{
  await server.ssrLoadModule('/src/content/index.ts');
  const {readDesignShare}=await server.ssrLoadModule('/src/core/save/designPackage.ts');
  const results=[];
  for(const [file,count] of [['triangle.swd',1],['nested.swdp',2]]){
    const code=execFileSync(binary,['share',resolve(root,'native/fixtures',file)],{encoding:'utf8'}).trim();
    const result=readDesignShare(code);
    const designs=result.bundle?.designs??[result.legacy];
    if(designs.length!==count)throw new Error(`${file}: lost reference body`);
    results.push({file,format:code.split('.')[0],webAccepted:true,documents:designs.length,shapes:designs.reduce((n,d)=>n+d.doc.shapes.length,0)});
  }
  writeFileSync(resolve(root,'native/reports/web-interop.json'),JSON.stringify({oracle:'actual web readDesignShare validation',results},null,2)+'\n');
  console.log(JSON.stringify(results));
}finally{await server.close();}
