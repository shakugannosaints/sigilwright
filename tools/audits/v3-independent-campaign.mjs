/** Audit the actual restored entry/middle/late saves of a graduated fixed campaign. */
import { readFileSync, writeFileSync, mkdirSync, existsSync, openSync, closeSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

export function selectIndependentCheckpoints(run) {
  if (run.economyVersion !== 3 || run.freshSave !== true || run.ending !== true || run.termination !== 'graduated'
    || !run.inputFiles || Object.keys(run.inputFiles).length || run.priceDesign || run.priceMap || run.tuning || !run.generativeSearch)
    throw Error('Independent final audit requires a graduated fixed-rule unfunded new save')
  const selected = []
  for (let ward = 1; ward <= 6; ward++) for (const phase of ['restored-entry', 'middle', 'late']) {
    const rows = (run.frozenStates ?? []).filter(row => row.ward === ward && row.phase === phase)
    if (rows.length !== 1) throw Error(`Expected one actual checkpoint: ${ward}/${phase}`)
    const row = rows[0]
    if (!/^[a-zA-Z0-9_.-]+\.txt$/.test(row.file) || basename(row.file) !== row.file
      || !Number.isFinite(row.hours) || row.hours < 0 || row.hours > run.hours)
      throw Error(`Invalid checkpoint identity: ${ward}/${phase}`)
    selected.push(row)
  }
  if (new Set(selected.map(row => row.file)).size !== 18) throw Error('A checkpoint was reused for different stages')
  for (let i = 1; i < selected.length; i++) if (selected[i].hours < selected[i - 1].hours)
    throw Error('Checkpoint chronology differs from the campaign')
  return selected
}

export async function main(args = process.argv.slice(2)) {
  const [input, output, ...flags] = args
  if (!input || !output || flags.some(flag => flag !== '--dry-run'))
    throw Error('v3-independent-campaign.mjs <campaign.json> <fresh-output-directory> [--dry-run]')
  const reportPath = resolve(input), out = resolve(output), bytes = readFileSync(reportPath), run = JSON.parse(bytes)
  const selected = selectIndependentCheckpoints(run)
  const drift = Object.entries(run.sourceHashes ?? {}).filter(([path, expected]) => {
    try { return hash(readFileSync(path)) !== expected } catch { return true }
  }).map(([path]) => path)
  if (!Object.keys(run.sourceHashes ?? {}).length || drift.length) throw Error(`Campaign source mismatch: ${drift.join(', ')}`)
  const checkpoints = selected.map(row => {
    const path = resolve(dirname(reportPath), row.file), checkpoint = readFileSync(path)
    return { ...row, path, bytes: checkpoint.length, sha256: hash(checkpoint) }
  })
  const auditorSources = Object.fromEntries(['tools/audits/v3-state-audit.mjs', 'tools/audits/manual-economy-model.ts',
    'tools/audits/v3-independent-campaign.mjs'].map(path => [path, hash(readFileSync(path))]))
  const manifest = { boundary: 'Independent Decimal delivery and finite hand-built families at eighteen actual states. No campaign advance, grants, price overrides or global-optimum claim.',
    input: { path: reportPath, bytes: bytes.length, sha256: hash(bytes) }, cohort: run.cohort, strategy: run.strategy,
    sourceHashes: run.sourceHashes, auditorSources, checkpoints, stage: 'preflight' }
  if (flags.includes('--dry-run')) { console.log(JSON.stringify(manifest, null, 2)); return }
  if (existsSync(out)) throw Error('Independent evidence requires a fresh output directory')
  mkdirSync(out, { recursive: true })
  const persist = () => writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2))
  manifest.startedAt = new Date().toISOString(); manifest.stage = 'independent-state-audit'; persist()
  const log = openSync(`${out}/run.log`, 'wx')
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SIM_|AUDIT_)/i.test(key)))
    manifest.exitCode = await new Promise((done, fail) => {
      const child = spawn(process.execPath, ['--max-old-space-size=6144', 'tools/audits/v3-state-audit.mjs', `${out}/states.json`,
        ...checkpoints.map(row => row.path)], { env, stdio: ['ignore', log, log], windowsHide: true })
      manifest.pid = child.pid; persist(); child.once('error', fail); child.once('exit', done)
    })
    if (manifest.exitCode !== 0) throw Error(`Independent calculation exited with ${manifest.exitCode}`)
    const result = JSON.parse(readFileSync(`${out}/states.json`, 'utf8'))
    if (result.pricing?.kind !== 'fixed-balance-table' || result.rows?.length !== 18) throw Error('Incomplete fixed-price state audit')
    for (let i = 0; i < checkpoints.length; i++) {
      const actual = result.rows[i], expected = checkpoints[i]
      if (actual.path !== expected.path || actual.sha256 !== expected.sha256 || actual.ward !== expected.ward
        || Math.abs(actual.hours - expected.hours) > 1e-8) throw Error(`Checkpoint content mismatch: ${expected.file}`)
      if (!actual.hand) throw Error(`No hand-built configuration was evaluated: ${expected.file}`)
      if (!actual.foundationRestored) throw Error(`Checkpoint still contains a reset recovery valley: ${expected.file}`)
      actual.phase = expected.phase
    }
    // Detect a changed checkpoint or source rather than silently combining runs.
    for (const row of checkpoints) if (hash(readFileSync(row.path)) !== row.sha256) throw Error(`Checkpoint changed: ${row.file}`)
    for (const [path, expected] of Object.entries(run.sourceHashes))
      if (hash(readFileSync(path)) !== expected) throw Error(`Campaign source changed: ${path}`)
    for (const [path, expected] of Object.entries(auditorSources))
      if (hash(readFileSync(path)) !== expected || result.sourceHashes[path] !== undefined && result.sourceHashes[path] !== expected)
        throw Error(`Independent auditor changed: ${path}`)
    writeFileSync(`${out}/states.json`, JSON.stringify(result, null, 2))
    manifest.stage = 'complete'
  } catch (error) {
    manifest.stage = 'failed'; manifest.error = String(error); process.exitCode = 1; console.error(manifest.error)
  } finally { closeSync(log); manifest.finishedAt = new Date().toISOString(); persist() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
