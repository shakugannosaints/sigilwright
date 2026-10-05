import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer,build} from 'vite';
const root=process.cwd(),temp=process.argv[2]||'F:/temp/codex/sigilwright-wasm-bench';
await fs.mkdir(temp,{recursive:true});
const dir=path.join(root,'tools/audits/wasm-bench');
let source=(await fs.readFile(path.join(root,'src/content/rules/chapter2.ts'),'utf8')).replaceAll('\r\n','\n');
const ruleStart=source.indexOf('  evaluate(f, ctx) {');
const ruleEnd=source.indexOf('\n  },\n})',ruleStart);
if(ruleStart<0||ruleEnd<0)throw new Error('Interstice rule extraction anchor changed');
const ruleBody=source.slice(ruleStart+'  evaluate(f, ctx) {'.length,ruleEnd).replace('findInterstices(f, sides)','findIntersticesUncached(f, sides, undefined, solve)');
source=source.slice(0,source.indexOf('\ndefineRule({')).replaceAll("'../../core/","'../../../src/core/").replaceAll("'../economy/","'../../../src/content/economy/");
source=source.replace('export function findIntersticesUncached(f: Features, sides: number[])','export function findIntersticesUncached(f: Features, sides: number[], batch?: (points: V2[], lines: Curve[], tol: number) => number[][])');
source=source.replace('=> number[][])', '=> number[][], solve?: (points: V2[], lines: Line[], prims: Features[\'active\'], tol: number, precision: number) => Interstice[])');
source=source.replace('const share = new Map<number, string>()', "if (solve) return solve(pts, lines, f.active.filter(s => s.family === 'polygon' && s.geom.center), tol, f.ctx?.precision ?? 0)\n  const share = new Map<number, string>()");
source=source.replace('const share = new Map<number, string>()','const memberships = batch?.(pts, lines.map(l => l.c), tol)\n  const share = new Map<number, string>()');
source=source.replace('for (const l of lines) {\n    const on: number[] = []','for (let li = 0; li < lines.length; li++) {\n    const l = lines[li]\n    const on: number[] = memberships?.[li] ?? []');
source=source.replace('for (let i = 0; i < N; i++) {\n      const p = pts[i]','for (let i = 0; !memberships && i < N; i++) {\n      const p = pts[i]');
source+=`\nexport function evaluateWithWasm(f: Features, ctx: any, solve: any) {${ruleBody}\n}\n`;
await fs.writeFile(path.join(dir,'interstice.generated.ts'),source);
const samples=[];
if (!process.argv.includes('--reuse')) {
const server=await createServer({root,server:{middlewareMode:true}});
try {
 await server.ssrLoadModule('/src/content/index.ts');
 const {buildFeaturesUncached}=await server.ssrLoadModule('/src/core/sigil/features.ts');
 const {analyze,defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts');
 const {importDesign}=await server.ssrLoadModule('/src/core/save/save.ts');
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
 const ctx=defaultContext({wardTier:6,capacity:1e9,precision:.02,symCap:32,junctionCap:40});
 const dense=importDesign((await fs.readFile('tests/fixtures/dense-editor-code.txt','utf8')).trim()).doc;
 const medium=JSON.parse(await fs.readFile(process.argv[3]||'F:/temp/codex/sigilwright-overlap-audit/package.json','utf8')).designs[0].doc;
 const large=JSON.parse(await fs.readFile(process.argv[4]||'F:/temp/codex/sigilwright-overlap-audit/yantra-package.json','utf8')).designs[0].doc;
 for(const [name,doc] of [['small', {...medium,shapes:medium.shapes.slice(0,32)}],['amplifier334',medium],['dense755',dense],['yantra934',large]]) {
   console.log('Preparing',name,doc.shapes.length);
   const t=performance.now(), f=buildFeaturesUncached(doc,ctx), featuresMs=performance.now()-t;
   const profile={};
   const originals=[];
   for(const r of R.rules.all()){const fn=r.evaluate;originals.push([r,fn]);r.evaluate=(...args)=>{const start=performance.now();try{return fn(...args)}finally{profile[r.id]=(profile[r.id]||0)+performance.now()-start}}}
   const a0=performance.now();const a=analyze(doc,ctx);const coldMs=performance.now()-a0;
   const a1=performance.now();const warm=analyze(doc,ctx);const warmMs=performance.now()-a1;
   for(const[r,fn]of originals)r.evaluate=fn;
   samples.push({name,doc,features:{...f,src:undefined,byId:undefined,applied:undefined},baseline:{featuresMs,coldMs,warmMs,active:f.active.length,points:f.points.length,curves:f.active.reduce((n,s)=>n+s.geom.curves.length,0),total:a.total,warmTotal:warm.total,profile}});
   console.log(name,JSON.stringify(samples.at(-1).baseline));
   await fs.writeFile(path.join(temp,'samples.json'),JSON.stringify(samples));
 }
} finally{await server.close()}
}
await fs.copyFile(path.join(temp,'samples.json'),path.join(dir,'samples.generated.json'));
await fs.copyFile(path.join(temp,'kernel.wasm'),path.join(dir,'kernel.generated.wasm'));
await build({root,configFile:false,base:'./',build:{outDir:path.join(temp,'web'),emptyOutDir:true,rollupOptions:{input:path.join(dir,'index.html')}}});
console.log('Benchmark build ready',temp);
