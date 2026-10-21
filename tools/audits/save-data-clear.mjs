// Destructive checks run only in fresh browser contexts on these owned fixture origins.
// Requires Vite on ports 3214 (startup) and 5214 (save compatibility).
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const output = resolve(process.argv[2] ?? 'F:/temp/codex/save-data-clear-20261021')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const checks = [], errors = []
const check = (name, value) => { assert.ok(value, name); checks.push(name) }
const warning = '该功能会彻底删除你的所有存档数据'
async function seed(page) {
  await page.evaluate(async () => {
    if (location.hostname !== '127.0.0.1' || !['3214', '5214'].includes(location.port)) throw Error('Not an audit origin')
    for (const slot of [1, 2, 3]) localStorage.setItem(slot === 1 ? 'sigilwright.save.v1' : `sigilwright.save.slot${slot}.v1`, `fixture-slot-${slot}`)
    localStorage.setItem('sigilwright.retired-stage-backup.v1', 'fixture-original')
    sessionStorage.setItem('fixture-session', 'present')
    for (const name of ['sigilwright.retired-stage-backups.v1', 'fixture-extra-database']) await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('fixture')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => { request.result.close(); resolve() }
    })
    const cache = await caches.open('fixture-site-cache'); await cache.put('/__clear-fixture', new Response('fixture'))
  })
}
async function snapshot(page) {
  return page.evaluate(async () => ({ local: Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])), session: Object.fromEntries(Object.keys(sessionStorage).map(k => [k, sessionStorage.getItem(k)])), databases: (await indexedDB.databases()).map(d => d.name).sort(), caches: (await caches.keys()).sort() }))
}
async function erase(page, button, label) {
  await seed(page)
  const before = await snapshot(page)
  page.once('dialog', dialog => dialog.dismiss())
  await button.click()
  check(`${label}: cancelling preserves every storage area`, JSON.stringify(await snapshot(page)) === JSON.stringify(before))
  // Observe deletion before the fixture can seed fresh data after the real reload.
  await page.route('**/tests/fixtures/*.html*', route => route.fulfill({ contentType: 'text/html', body: '<html><body>Clear completed</body></html>' }))
  page.once('dialog', dialog => { check(`${label}: confirmation repeats the warning`, dialog.message().includes(warning) || dialog.message().includes('permanently delete all your save data')); void dialog.accept() })
  await button.click()
  await page.getByText('Clear completed', { exact: true }).waitFor()
  const after = await snapshot(page)
  check(`${label}: all three slots, backups, databases, caches and settings are gone`, Object.keys(after.local).length === 0 && Object.keys(after.session).length === 0 && after.databases.length === 0 && after.caches.length === 0)
}
try {
  const startupContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const startup = await startupContext.newPage()
  startup.on('pageerror', error => errors.push(error.message))
  await startup.goto('http://127.0.0.1:3214/tests/fixtures/startup-guard.html?case=timeout')
  await startup.getByRole('heading', { name: '游戏启动未完成' }).waitFor()
  writeFileSync(resolve(output, 'startup-snapshot.txt'), await startup.locator('body').ariaSnapshot())
  check('startup: last-resort guidance replaces the prohibition', (await startup.locator('#startup-status').innerText()).includes('仅在你没有其他办法时删除网站数据。'))
  check('startup: exact warning is visible', await startup.getByText(warning, { exact: true }).isVisible())
  await startup.screenshot({ path: resolve(output, 'startup-warning.png') })
  await erase(startup, startup.getByRole('button', { name: '清除网站数据', exact: true }), 'startup')
  await startupContext.close()

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5214/tests/fixtures/save-compatibility.html')
  await page.waitForFunction(() => window.saveCompatibilityFixture)
  await page.evaluate(() => window.saveCompatibilityFixture.recovery())
  const recovery = page.getByRole('dialog', { name: '存档恢复与反馈' })
  await recovery.waitFor()
  writeFileSync(resolve(output, 'recovery-snapshot.txt'), await recovery.ariaSnapshot())
  check('in-game: exact warning is visible', await recovery.getByText(warning, { exact: true }).isVisible())
  const downloadEvent = page.waitForEvent('download')
  await recovery.getByRole('button', { name: '备份原始数据', exact: true }).click()
  const download = await downloadEvent, backupPath = resolve(output, 'fixture-backup.save')
  await download.saveAs(backupPath)
  const backup = readFileSync(backupPath)
  check('export: diagnostic backup is complete JSON regardless of filename suffix', JSON.parse(backup).format === 'sigilwright-raw-save-v1')
  await recovery.getByRole('button', { name: '关闭', exact: true }).click()
  await page.evaluate(() => window.saveCompatibilityFixture.settings())
  const settings = page.getByRole('dialog'), input = settings.locator('input[type=file]:not([aria-label])')
  check('settings: file chooser accepts .save', (await input.getAttribute('accept')).split(',').includes('.save'))
  await input.setInputFiles({ name: 'recovery.save', mimeType: 'application/octet-stream', buffer: backup })
  const compatibility = page.getByRole('dialog', { name: '存档兼容恢复' })
  await compatibility.waitFor()
  check('settings: .save backup reaches compatibility recovery', await compatibility.isVisible())
  await compatibility.getByRole('radio', { name: /尝试恢复游戏进度/ }).check()
  await compatibility.getByRole('checkbox', { name: /我接受旧进度/ }).check()
  await compatibility.getByRole('button', { name: '分析并预览恢复结果' }).click()
  await compatibility.getByRole('button', { name: '保存恢复后的存档' }).waitFor()
  check('settings: real .save backup reconstructs its artwork in the preview', (await compatibility.innerText()).includes('可用阵图 1 幅'))
  check('preview: active slot remains untouched', (await page.evaluate(() => window.saveCompatibilityFixture.state())).slot === 1)
  await compatibility.getByRole('button', { name: '关闭', exact: true }).click()
  const damaged = page.getByRole('group', { name: '存档位 1', exact: true }).locator('input[type=file]')
  check('damaged slot: file chooser also accepts .save', (await damaged.getAttribute('accept')).split(',').includes('.save'))
  await damaged.setInputFiles({ name: 'recovery.save', mimeType: 'application/octet-stream', buffer: backup })
  await compatibility.waitFor()
  check('damaged slot: .save backup reaches recovery', await compatibility.isVisible())
  await compatibility.getByRole('button', { name: '关闭', exact: true }).click()
  await page.evaluate(() => window.saveCompatibilityFixture.recovery())
  await page.setViewportSize({ width: 390, height: 844 })
  await recovery.getByText(warning, { exact: true }).scrollIntoViewIfNeeded()
  check('in-game: warning panel fits a 390px viewport', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: resolve(output, 'recovery-warning-mobile.png') })
  await page.evaluate(() => window.saveCompatibilityFixture.language('en-US'))
  check('in-game: English warning is visible', await page.getByText('This feature will permanently delete all your save data', { exact: true }).isVisible())
  await erase(page, page.getByRole('button', { name: 'Clear website data', exact: true }), 'in-game')
  await context.close()
  check('no uncaught browser errors', errors.length === 0)
  writeFileSync(resolve(output, 'browser.json'), JSON.stringify({ checks, errors }, null, 2))
  console.log(JSON.stringify({ passed: checks.length, errors, output }))
} finally { await browser.close() }
