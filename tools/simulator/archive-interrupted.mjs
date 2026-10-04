/** Archive stopped diagnostic lineages without inventing a campaign result. */
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { simulationLoader } from './loader.mjs'

const [destination, directory, ...labels] = process.argv.slice(2)
if (!destination || !directory || !labels.length) throw new Error('archive-interrupted.mjs <review-directory> <stopped-run-directory> <labels...>')
const root = resolve(directory), out = resolve(destination, 'data')
mkdirSync(out, { recursive: true })
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const server = await simulationLoader()
try {
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const runs = labels.map(label => {
    if (!/^[a-z0-9-]+$/i.test(label)) throw new Error('Expected a run label, not a path')
    const files = readdirSync(root).filter(name => (name === `${label}.json` || name.startsWith(`${label}-`)) && /\.(txt|json)$/.test(name))
    const archive = files.map(name => {
      const bytes = readFileSync(`${root}/${name}`)
      writeFileSync(`${out}/${name}.gz`, gzipSync(bytes, { level: 9 }))
      return { file: `data/${name}.gz`, bytes: bytes.length, sha256: digest(bytes) }
    })
    const progress = JSON.parse(readFileSync(`${root}/${label}-progress.json`))
    const state = deserialize(readFileSync(`${root}/${label}-checkpoint.txt`, 'utf8'))
    const latest = progress.snapshots.at(-1)
    if (Math.abs(state.life.playTime / 3600 - latest.hours) > 1e-9 || state.ward !== latest.ward)
      throw new Error(`Inconsistent checkpoint/progress for ${label}; stop the writer before archival`)
    const priceFile = files.includes(`${label}-price-map.json`)
    const map = priceFile ? JSON.parse(readFileSync(`${root}/${label}-price-map.json`)) : {}
    const sourceDrift = Object.entries(progress.sourceHashes ?? {}).flatMap(([path, expected]) => {
      try { return digest(readFileSync(path)) === expected ? [] : [path] } catch { return [path] }
    })
    return { label, kind: priceFile ? 'interrupted-or-resumed-offline-price-training' : 'interrupted-fixed-price-diagnostic', ending: Boolean(state.flags.ending),
      checkpointHours: state.life.playTime / 3600, ward: state.ward, stages: progress.stages,
      operationCounts: progress.operationCounts, observedUnities: progress.resets.filter(r => r.method === 'unify'),
      observedPriceLevels: Object.fromEntries(Object.entries(map).map(([id, rows]) => [id, rows.filter(Boolean).length])),
      sourceHashes: progress.sourceHashes, sourceDrift, archive }
  })
  writeFileSync(`${out}/interrupted-training.json`, JSON.stringify({
    archivedAt: new Date().toISOString(),
    boundary: 'Stopped diagnostics, not completed acceptance. Resumed stage durations do not equal whole chapter durations. Price maps, when present, are offline training observations.',
    runs
  }, null, 2))
  console.log(JSON.stringify(runs.map(r => ({ label: r.label, checkpointHours: r.checkpointHours, ward: r.ward,
    files: r.archive.length, sourceDrift: r.sourceDrift.length }))))
} finally { await server.close() }
