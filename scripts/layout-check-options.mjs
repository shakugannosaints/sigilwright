import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

function list(value, label) {
  const entries = value.split(',').map(entry => entry.trim())
  if (entries.some(entry => !entry)) throw new Error(`${label} must contain a non-empty matrix`)
  return entries
}

/** Parse before launching a browser so an invalid matrix fails without a partial run. */
export function layoutCheckOptions(env = process.env, platform = process.platform) {
  const saves = list(env.LAYOUT_SAVES ?? '', 'LAYOUT_SAVES').map(entry => {
    const separator = entry.indexOf(':')
    const name = entry.slice(0, separator).trim(), path = entry.slice(separator + 1).trim()
    // eslint-disable-next-line no-control-regex -- Windows filenames reject control characters as well as punctuation.
    if (separator < 1 || !name || !path || name === '.' || name === '..' || /[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
      throw new Error('LAYOUT_SAVES entries must use name:path with a filename-safe name')
    }
    return { name, path }
  })
  const viewports = list(env.LAYOUT_VP ?? '1280x720,1366x768,1440x900,1920x1080', 'LAYOUT_VP').map(entry => {
    if (!/^\d+x\d+$/.test(entry)) throw new Error('LAYOUT_VP entries must use widthxheight')
    const viewport = entry.split('x').map(Number)
    if (viewport.some(value => !Number.isSafeInteger(value) || value <= 0)) throw new Error('LAYOUT_VP dimensions must be positive integers')
    return viewport
  })
  const scales = list(env.LAYOUT_SCALES ?? '0.9,1,1.1', 'LAYOUT_SCALES').map(entry => {
    const scale = Number(entry)
    if (!Number.isFinite(scale) || scale <= 0) throw new Error('LAYOUT_SCALES must contain positive finite numbers')
    return scale
  })
  const base = platform === 'win32' ? 'F:/temp/codex' : tmpdir()
  return { saves, viewports, scales, out: resolve(env.LAYOUT_OUT ?? join(base, 'sigilwright-layout')) }
}

export function assertLayoutCoverage(checks) {
  if (!Number.isSafeInteger(checks) || checks < 1) throw new Error('Layout check completed without checking a view')
}

/** Keep the explicit executable overrides and the production smoke browser order. */
export async function launchLayoutBrowser(chromium, env = process.env) {
  const executablePath = env.EDGE_PATH || env.CHROME
  const choices = executablePath ? [{ executablePath }] : [{}, { channel: 'msedge' }, { channel: 'chrome' }]
  const failures = []
  for (const choice of choices) {
    try {
      return await chromium.launch({ headless: true, timeout: 30000,
        args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'], ...choice })
    } catch (error) { failures.push(error instanceof Error ? error.message : String(error)) }
  }
  throw new Error(`No usable Chromium browser. Set EDGE_PATH if needed.\n${failures.join('\n')}`)
}
