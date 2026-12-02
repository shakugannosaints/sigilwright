import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron } from 'playwright'

const packageDir = process.argv[2]
if (!packageDir) throw new Error('Usage: node scripts/smoke-desktop.mjs <desktop package directory>')
const entry = {
  win32: 'Sigilwright.exe',
  linux: 'sigilwright',
  darwin: 'Sigilwright.app/Contents/MacOS/Sigilwright',
}[process.platform]
const profile = await mkdtemp(join(tmpdir(), 'sigilwright-desktop-smoke-'))
let app
try {
  app = await _electron.launch({
    executablePath: resolve(packageDir, entry),
    args: [`--user-data-dir=${profile}`],
    timeout: 30_000,
  })
  const window = await app.firstWindow({ timeout: 30_000 })
  await window.waitForURL('sigilwright://game/', { timeout: 30_000 })
  await window.locator('.ts-go:enabled').waitFor({ timeout: 30_000 })
  console.log('The packaged game opened to its playable title screen.')
} finally {
  try {
    await app?.close()
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 4 })
  }
}
