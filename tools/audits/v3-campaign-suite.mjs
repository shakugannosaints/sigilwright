/** Frozen-source, unfunded campaign suite. Logs and failures are retained. */
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2), output = args.find(a => !a.startsWith('--'))
if (!output) throw Error('v3-campaign-suite.mjs <fresh-output-directory> [--parallel=2] [--max-hours=1000] [--dry-run]')
const out = resolve(output), parallel = Number(args.find(a => a.startsWith('--parallel='))?.slice(11) ?? 2)
const hours = Number(args.find(a => a.startsWith('--max-hours='))?.slice(12) ?? 1000)
if (![1, 2].includes(parallel) || !Number.isFinite(hours) || hours <= 0) throw Error('Invalid suite limits')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const sources = () => Object.fromEntries(['src/core', 'src/content', 'tools/simulator'].flatMap(root =>
  readdirSync(root, { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p) && p !== 'report.mjs')
    .map(p => `${root}/${p.replaceAll('\\', '/')}`)).sort().map(p => [p, hash(readFileSync(p))]))
const frozen = sources(), signature = data => hash(JSON.stringify(Object.entries(data).sort(([a], [b]) => a.localeCompare(b))))
const sourceSignature = signature(frozen)
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SIM_|AUDIT_)/i.test(key)))
const jobs = [
  { cohort: 'skilled', dt: 30, policy: 'growth' }, { cohort: 'ordinary', dt: 30, policy: 'growth' },
  { cohort: 'extreme', dt: 30, policy: 'growth' }, { cohort: 'skilled', dt: 5, policy: 'growth' },
  { cohort: 'skilled', dt: 30, policy: 'short' }, { cohort: 'skilled', dt: 30, policy: 'peak' },
].map(job => ({ ...job, label: `v3-fixed-${job.cohort}-dt${job.dt}-${job.policy}`, status: 'pending' }))
const command = job => ({ args: ['--max-old-space-size=6144', 'tools/simulator/calibrate.mjs', job.cohort],
  env: { ...env, SIM_OUT: out, SIM_LABEL: job.label, SIM_DT: String(job.dt), SIM_HOURS: String(hours), SIM_RESET_POLICY: job.policy, SIM_GEOMETRY_CACHE: `${out}/geometry-cache` } })
if (args.includes('--dry-run')) {
  console.log(JSON.stringify({ boundary: 'Preflight only; no campaigns executed.', parallel, sourceSignature,
    jobs: jobs.map(job => ({ ...job, command: [process.execPath, ...command(job).args],
      simulationEnvironment: Object.fromEntries(Object.entries(command(job).env).filter(([key]) => /^SIM_/i.test(key))) })) }, null, 2))
} else {
  if (existsSync(`${out}/suite.json`)) throw Error('Use a fresh suite directory; existing evidence is never overwritten')
  mkdirSync(out, { recursive: true })
  const manifest = { boundary: 'Six fixed-rule, unfunded new saves. Drawing is instant; operation counts are separate. Duration is a reference. A successful process does not imply pacing acceptance.',
    startedAt: new Date().toISOString(), head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    workingDirectory: process.cwd(), sourceHashes: frozen, sourceSignature, parallel, maxHours: hours, jobs }
  const persist = () => writeFileSync(`${out}/suite.json`, JSON.stringify(manifest, null, 2))
  persist()
  let drift = false
  async function worker() {
    for (;;) {
      if (drift || signature(sources()) !== sourceSignature) { drift = true; return }
      const job = jobs.find(j => j.status === 'pending')
      if (!job) return
      job.status = 'running'; job.startedAt = new Date().toISOString(); persist()
      console.log(`START ${job.label}`)
      const log = openSync(`${out}/${job.label}.log`, 'wx'), invocation = command(job)
      try {
        const code = await new Promise((done, fail) => {
          const child = spawn(process.execPath, invocation.args, { env: invocation.env, stdio: ['ignore', log, log], windowsHide: true })
          child.once('error', fail); child.once('exit', done)
          job.pid = child.pid; persist()
        })
        job.exitCode = code
        if (code !== 0) throw Error(`Campaign exited with ${code}`)
        const run = JSON.parse(readFileSync(`${out}/${job.label}.json`))
        if (!run.freshSave || !run.inputFiles || Object.keys(run.inputFiles).length || run.tuning || run.priceDesign || run.priceMap || !run.generativeSearch || run.economyVersion !== 3
          || run.cohort !== job.cohort || run.dt !== job.dt || run.strategy.resetPolicy !== job.policy
          || signature(run.sourceHashes) !== sourceSignature) throw Error('Campaign metadata or frozen source mismatch')
        job.status = run.ending ? 'graduated' : 'unfinished'; job.hours = run.hours; job.termination = run.termination
        job.chapterHours = run.chapters.map(c => c.duration)
      } catch (error) { job.status = 'failed'; job.error = String(error) }
      finally { closeSync(log); job.finishedAt = new Date().toISOString(); persist() }
      console.log(`DONE ${job.label} ${job.status} ${job.hours ?? ''}`)
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker))
  manifest.sourceDrift = signature(sources()) !== sourceSignature || drift
  if (manifest.sourceDrift) for (const job of jobs.filter(j => j.status === 'pending')) job.status = 'not-run-source-changed'
  manifest.finishedAt = new Date().toISOString(); persist()
  if (manifest.sourceDrift || jobs.some(j => j.status !== 'graduated')) process.exitCode = 1
}
