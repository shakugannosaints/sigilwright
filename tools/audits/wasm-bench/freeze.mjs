import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const target=process.argv[2];if(!target)throw new Error('Provide a new snapshot directory');
try{await fs.access(target);throw new Error('Snapshot directory already exists; choose a new directory')}catch(e){if(e.code!=='ENOENT')throw e;}
await fs.mkdir(target,{recursive:true});
await fs.cp('src',path.join(target,'src'),{recursive:true});
await fs.cp('tools/simulator',path.join(target,'tools/simulator'),{recursive:true,filter:p=>!p.includes('.audit')});
await fs.cp('tools/audits/wasm-bench',path.join(target,'tools/audits/wasm-bench'),{recursive:true});
const require=createRequire(import.meta.url);
for(const name of ['react','react-dom','fflate','break_eternity.js','zustand']){
 const dir=path.dirname(require.resolve(`${name}/package.json`));await fs.cp(dir,path.join(target,'node_modules',name),{recursive:true,dereference:true});
}
const reactRequire=createRequire(require.resolve('react-dom/package.json'));
await fs.cp(path.dirname(reactRequire.resolve('scheduler/package.json')),path.join(target,'node_modules/scheduler'),{recursive:true,dereference:true});
await fs.writeFile(path.join(target,'package.json'),JSON.stringify({type:'module'}));
const hashes={};for(const file of ['src/content/rules/chapter2.ts','src/core/sigil/features.ts','src/core/sigil/symmetry-geometry.ts','src/ui/sigil/render.tsx','tools/audits/wasm-bench/kernel.rs'])hashes[file]=createHash('sha256').update(await fs.readFile(path.join(target,file))).digest('hex');
await fs.writeFile(path.join(target,'snapshot.json'),JSON.stringify({created:new Date().toISOString(),hashes},null,2));console.log(target);
