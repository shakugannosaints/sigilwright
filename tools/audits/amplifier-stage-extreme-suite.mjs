/** Run stage-local searches in separate processes to bound geometry-cache memory.
 * node tools/audits/amplifier-stage-extreme-suite.mjs RUN_ROOT [stages|funding] [--prefix=PAID_PREFIX]
 * RUN_ROOT/capture must contain the paid capture run, never synthetic unlocks.
 */
import { readFileSync, writeFileSync, mkdirSync, openSync, closeSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = resolve(process.argv[2]), group = process.argv[3] ?? 'stages'
assert.ok(['stages', 'funding'].includes(group))
const prefix = resolve(process.argv.find(a => a.startsWith('--prefix='))?.slice('--prefix='.length) ?? join(root, 'prefix'))
const targets = group === 'stages' ? [
  { name: 'chapter1', input: join(prefix, 'ordinary-before-ward2.txt') },
  { name: 'chapter2', input: join(prefix, 'ordinary-before-ward3.txt') },
  ...[3, 4, 5].map(ward => ({ name: `chapter${ward}`, input: join(root, 'capture', `before-ward${ward + 1}.txt.gz`) })),
] : ['r.sub.depth2', 'r.sub.depth3', 'r.sub.full', 'r.amp.14', 'r.amp.eff.5', 'work.3', 'work.5']
  .map(id => ({ name: id, input: join(root, 'capture', `funding-${id}.txt.gz`) }))
mkdirSync(join(root, group), { recursive: true })
const completed = []
for (const target of targets) {
  const output = join(root, group, target.name), log = join(root, group, `${target.name}.log`)
  const inputSHA256 = createHash('sha256').update(readFileSync(target.input)).digest('hex')
  const fd = openSync(log, 'w'), started = performance.now()
  const run = spawnSync(process.execPath, ['tools/audits/amplifier-stage-extreme.mjs', target.input, output],
    { stdio: ['ignore', fd, fd], timeout: 900000 })
  closeSync(fd)
  const row = { ...target, output, log, inputSHA256, exit: run.status, signal: run.signal,
    error: run.error?.message, wallSeconds: (performance.now() - started) / 1000 }
  completed.push(row)
  writeFileSync(join(root, group, 'runs.json'), JSON.stringify(completed, null, 2) + '\n')
  console.log(JSON.stringify(row))
  assert.equal(run.status, 0, `Search failed: ${log}`)
  const result = JSON.parse(readFileSync(join(output, 'result.json')))
  assert.equal(result.completed, true); assert.equal(result.quick, false)
  assert.equal(result.inputSHA256, inputSHA256)
}
