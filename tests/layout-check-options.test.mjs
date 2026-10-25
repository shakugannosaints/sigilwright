import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { assertLayoutCoverage, launchLayoutBrowser, layoutCheckOptions } from '../scripts/layout-check-options.mjs'

const valid = { LAYOUT_SAVES: 'early:F:/temp/codex/save.txt' }

describe('layout check inputs', () => {
  it('preserves Windows drive letters and accepts a complete matrix', () => {
    const options = layoutCheckOptions({ LAYOUT_SAVES: '早期:F:\\temp\\codex\\save.txt,late:D:/saves/late.txt', LAYOUT_VP: '390x844,1600x1000', LAYOUT_SCALES: '1,1.5' })
    expect(options.saves).toEqual([{ name: '早期', path: 'F:\\temp\\codex\\save.txt' }, { name: 'late', path: 'D:/saves/late.txt' }])
    expect(options.viewports).toEqual([[390, 844], [1600, 1000]])
    expect(options.scales).toEqual([1, 1.5])
    expect(layoutCheckOptions(valid, 'win32').out).toBe(resolve('F:/temp/codex/sigilwright-layout'))
    expect(layoutCheckOptions({ ...valid, LAYOUT_OUT: 'custom-layout-output' }).out).toBe(resolve('custom-layout-output'))
  })

  it.each([
    {}, { LAYOUT_SAVES: '' }, { LAYOUT_SAVES: 'early' }, { LAYOUT_SAVES: 'early:' },
    { LAYOUT_SAVES: '../early:save.txt' }, { LAYOUT_SAVES: 'early:save.txt,' }, { LAYOUT_SAVES: ' :save.txt' },
    { ...valid, LAYOUT_VP: '' }, { ...valid, LAYOUT_VP: '0x720' }, { ...valid, LAYOUT_VP: '390.5x844' },
    { ...valid, LAYOUT_SCALES: '' }, { ...valid, LAYOUT_SCALES: '0' }, { ...valid, LAYOUT_SCALES: 'NaN' },
    { ...valid, LAYOUT_SCALES: 'Infinity' },
  ])('rejects an incomplete or invalid matrix: %j', env => {
    expect(() => layoutCheckOptions(env)).toThrow(/LAYOUT_/)
  })

  it('fails the CLI before browser launch when the save matrix is empty', () => {
    const run = spawnSync(process.execPath, [resolve('scripts/layout_check.mjs')], {
      env: { ...process.env, LAYOUT_SAVES: '', EDGE_PATH: 'missing-browser-for-zero-coverage-test' }, encoding: 'utf8', timeout: 10000,
    })
    expect(run.error).toBeUndefined()
    expect(run.status).not.toBe(0)
    expect(run.stderr).toContain('LAYOUT_SAVES must contain a non-empty matrix')
    expect(run.stderr).not.toContain('No usable Chromium browser')
  })

  it('rejects a completed run that found no matching views', () => {
    expect(() => assertLayoutCoverage(0)).toThrow('without checking a view')
    expect(() => assertLayoutCoverage(1)).not.toThrow()
  })
})

describe('layout check browser selection', () => {
  it('uses EDGE_PATH before the legacy CHROME override', async () => {
    const browser = {}, launch = vi.fn().mockResolvedValue(browser)
    expect(await launchLayoutBrowser({ launch }, { EDGE_PATH: 'edge.exe', CHROME: 'chrome.exe' })).toBe(browser)
    expect(launch).toHaveBeenCalledOnce()
    expect(launch.mock.calls[0][0].executablePath).toBe('edge.exe')
    expect(launch.mock.calls[0][0].args).toContain('--mute-audio')
  })

  it('falls back from bundled Chromium to installed Edge and Chrome', async () => {
    const browser = {}, launch = vi.fn().mockRejectedValueOnce(new Error('Chromium absent')).mockRejectedValueOnce(new Error('Edge absent')).mockResolvedValue(browser)
    expect(await launchLayoutBrowser({ launch }, {})).toBe(browser)
    expect(launch.mock.calls.map(([options]) => options.channel)).toEqual([undefined, 'msedge', 'chrome'])
  })

  it('reports browser launch failures', async () => {
    const launch = vi.fn().mockRejectedValue(new Error('explicit browser absent'))
    await expect(launchLayoutBrowser({ launch }, { CHROME: 'custom-chromium' })).rejects.toThrow('explicit browser absent')
  })
})
