import { createServer } from 'vite'

/** Exact geometric memoization and indexing shared by calibration diagnostics. */
export const simulationLoader = () => createServer({ configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom',
  plugins: [{ name: 'exact-cluster-index', transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/core/sigil/features.ts')) {
      // Calibration repeatedly searches a much larger library than the editor.
      // Increase only its LRU storage; eviction still reruns the full evaluator.
      return code.replace('geometryCache.size > 512', 'geometryCache.size > 2048')
        .replace('geometryWeight > 400_000', 'geometryWeight > 4_000_000')
    }
    if (id.replaceAll('\\', '/').endsWith('/src/content/rules/chapter2.ts')) return code.replace('export function findInterstices(', 'function findIntersticesOriginal(') +
      '\nimport { memoizedInterstices } from "../../../tools/simulator/geometry-cache"\nexport function findInterstices(f, sides) { return memoizedInterstices(f, sides, findIntersticesOriginal) }\n'
    if (!id.replaceAll('\\', '/').endsWith('/src/core/geometry/intersect.ts')) return
    return code.replace(/export function clusterPoints(?:<T>)?\(/, 'export function clusterPointsOriginal(') +
      '\nexport { clusterPointsFast as clusterPoints } from "../../../tools/simulator/fast-cluster"\n'
  } }],
})
