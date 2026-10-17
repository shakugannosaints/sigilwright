import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

/** Exact geometric memoization and indexing shared by calibration diagnostics. */
export const simulationLoader = (options = {}) => {
  const root = resolve(options.root ?? process.env.SIM_ROOT ?? fileURLToPath(new URL('../../', import.meta.url)))
  let diskSetup = ''
  if (process.env.SIM_GEOMETRY_CACHE) {
    const sources = ['src/core', 'src/content', 'tools/simulator'].flatMap(folder =>
      readdirSync(resolve(root, folder), { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p) && p !== 'report.mjs')
        .map(p => `${folder}/${p.replaceAll('\\', '/')}`)).sort((a,b) => a.localeCompare(b))
      .map(p => [p, createHash('sha256').update(readFileSync(resolve(root,p))).digest('hex')])
    const epoch = createHash('sha256').update(JSON.stringify(sources)).digest('hex')
    diskSetup = `\nimport { configureGeometryDiskCache } from "../../../tools/simulator/geometry-cache"\nconfigureGeometryDiskCache(${JSON.stringify(resolve(process.env.SIM_GEOMETRY_CACHE))},${JSON.stringify(epoch)})\n`
  }
  return createServer({ root, configFile: false, ...(options.cacheDir ? { cacheDir:options.cacheDir } : {}),
  optimizeDeps:{ noDiscovery:true, include:[] }, resolve: { alias: {
    'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'),
    fflate: fileURLToPath(import.meta.resolve('fflate')),
  } },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom',
  plugins: [{ name: 'exact-cluster-index', transform(code, id) {
    // Price compilation derives prerequisite floors from the historical bases,
    // independently of a previously generated table. Default replays use it.
    if(options.planarResearch===false&&id.replaceAll('\\','/').endsWith('/src/content/economy/pricing.ts')){
      if(!code.includes('...PLANAR_PRICES.research'))throw Error('Planar research overlay changed')
      return code.replace('...PLANAR_PRICES.research','')
    }
    // Presentation projection runs after local settlement. Calibration retains
    // complete counts and quotaScores while avoiding expanded UI path samples.
    if(options.paintDetails==='summary'){
      if(id.replaceAll('\\','/').endsWith('/src/core/paint/types.ts'))return code.replace('export const PAINT_LINE_LIMIT = 2048','export const PAINT_LINE_LIMIT = 8')
      if(id.replaceAll('\\','/').endsWith('/src/core/paint/details.ts'))return code.replace('export const PAINT_DETAIL_LIMIT = 512','export const PAINT_DETAIL_LIMIT = 0')
    }
    if (id.replaceAll('\\', '/').endsWith('/src/core/sigil/features.ts')) {
      // Calibration repeatedly searches a much larger library than the editor.
      // Increase only its LRU storage; eviction still reruns the full evaluator.
      return code.replace('geometryCache.size > 512', 'geometryCache.size > 2048')
        .replace('geometryWeight > 400_000', 'geometryWeight > 4_000_000')
    }
    if (id.replaceAll('\\', '/').endsWith('/src/content/rules/chapter2.ts')) return code.replace('export function findInterstices(', 'function findIntersticesOriginal(') +
      '\nimport { memoizedInterstices } from "../../../tools/simulator/geometry-cache"\nexport function findInterstices(f, sides) { return memoizedInterstices(f, sides, findIntersticesOriginal) }\n' + diskSetup
    if (!id.replaceAll('\\', '/').endsWith('/src/core/geometry/intersect.ts')) return
    return code.replace(/export function clusterPoints(?:<T>)?\(/, 'export function clusterPointsOriginal(') +
      '\nexport { clusterPointsFast as clusterPoints } from "../../../tools/simulator/fast-cluster"\n'
  } }],
  })
}
