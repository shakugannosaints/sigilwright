import { build } from 'vite'
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'
const outDir = process.argv[2]
assert.ok(outDir && isAbsolute(outDir), 'Usage: <absolute temporary output directory>')
await build({ build: { outDir, emptyOutDir: false, rolldownOptions: { input: 'tests/fixtures/shell-startup.html' } } })
