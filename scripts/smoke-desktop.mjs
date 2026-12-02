import { spawnSync } from 'node:child_process'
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
if (process.argv.includes('--steam')) {
  const helper = {
    win32: 'resources/steam/SigilwrightSteam.exe',
    linux: 'resources/steam/SigilwrightSteam',
    darwin: 'Sigilwright.app/Contents/MacOS/SigilwrightSteam',
  }[process.platform]
  const result = spawnSync(resolve(packageDir, helper), [], { input: '', encoding: 'utf8', timeout: 15_000 })
  if (result.error) throw result.error
  if (result.status !== 1 || !result.stdout.includes('"error":"Steamworks initialization failed"')) {
    throw new Error(`Steamworks helper did not start as expected without Steam: ${result.stderr || result.stdout}`)
  }
  console.log('The packaged Steamworks helper loaded its platform library.')
}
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
