/** Read-only profiling of a design share code; never opens a player save. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { Session } from 'node:inspector'
const server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-editor-profile', server: { middlewareMode: true, hmr: { port: 0 }, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { buildSnapIndex, snapPoint } = await server.ssrLoadModule('/src/ui/studio/snap.ts')
  const { findResonance } = await server.ssrLoadModule('/src/core/sigil/resonance.ts')
  const { doc } = importDesign(readFileSync(process.argv[2] ?? 'tests/fixtures/dense-editor-code.txt', 'utf8').trim())
  const g = new Game(); g.state.ward = 6
  g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.invalidate()
  g.ctx().capacity = 8
  const times = [], record = (name, fn) => { const t = performance.now(), value = fn(); const row={name, ms:performance.now()-t}; times.push(row); console.log(row); return value }
  const detectors = []
  for(const def of R.named.all()) { const detect=def.detect; def.detect=(...args)=>{const t=performance.now(), result=detect(...args); detectors.push({name:def.id,ms:performance.now()-t});return result} }
  const session = new Session(); session.connect()
  const send = (method, params) => new Promise((resolve,reject)=>session.post(method,params,(e,r)=>e?reject(e):resolve(r)))
  await send('Profiler.enable'); await send('Profiler.start')
  const a = record('analysis', () => g.analyzeDoc(doc))
  record('resonance', () => findResonance(doc, g.ctx(), a))
  const idx = record('snap-index', () => buildSnapIndex(doc))
  for(const p of [{x:.01,y:.01},{x:.1,y:.1},{x:.3,y:.2}]) record(`snap-${p.x}`,()=>snapPoint(p,idx,{radius:.03,angles:[]}))
  const { profile } = await send('Profiler.stop'); session.disconnect()
  const nodes = new Map(profile.nodes.map(n=>[n.id,n])), counts = new Map()
  for(const id of profile.samples??[]) {const f=nodes.get(id).callFrame, key=`${f.functionName} ${f.url.split('/').at(-1)}:${f.lineNumber+1}`;counts.set(key,(counts.get(key)??0)+1)}
  const result = {shapes:doc.shapes.length, active:a.shapesActive,capacity:a.capacity,precision:g.ctx().precision,points:a.features.points.length,linePoints:a.lines.map(l=>[l.rule,l.points.length]),P:a.total,times,detectors:detectors.filter(x=>x.ms>10),hot:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,18)}
  console.log(JSON.stringify(result,null,2))
  if(process.argv[3]) writeFileSync(process.argv[3],JSON.stringify({result,profile},null,2))
} finally { await server.close() }
