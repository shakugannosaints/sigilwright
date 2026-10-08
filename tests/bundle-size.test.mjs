import { afterEach, beforeEach, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { randomBytes } from 'node:crypto'

const script = resolve('scripts/check-size.mjs')
const base = resolve(process.platform === 'win32' ? 'F:/temp/codex' : tmpdir())
let directory
beforeEach(() => {
  mkdirSync(base, { recursive: true })
  directory = mkdtempSync(join(base, 'sigilwright-bundle-size-test-'))
  mkdirSync(join(directory, 'dist', 'assets'), { recursive: true })
})
afterEach(() => {
  const target = realpathSync(directory)
  if (!target.startsWith(realpathSync(base) + sep) || !target.includes('sigilwright-bundle-size-test-')) throw new Error('Unsafe test cleanup')
  rmSync(target, { recursive: true, force: true })
})
const run = () => spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' })
it('reports Worker files and remaining budget using the same gzip accounting', () => {
  const content = 'self.onmessage = () => postMessage("ready");'
  writeFileSync(join(directory, 'dist', 'assets', 'compute.worker-test.js'), content)
  const result = run()
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('assets/compute.worker-test.js')
  expect(result.stdout).toContain(`Worker JS: ${(gzipSync(content).length / 1024).toFixed(1)} KiB`)
  expect(result.stdout).toMatch(/JS budget: .* remaining/)
})
it('still fails when the sum of separately shipped Workers exceeds the unchanged JS cap', () => {
  // Each file is under budget; together they exceed JS while staying below transfer.
  for (const name of ['a', 'b']) writeFileSync(join(directory, 'dist', 'assets', `${name}.worker-test.js`), randomBytes(1_150_000).toString('base64'))
  const result = run()
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/over budget: js .*excess/)
  expect(result.stderr).not.toContain('over budget: transfer')
})
