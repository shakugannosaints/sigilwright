// Run after pnpm build. Exercise the real window, preload, storage partitions and UI
// without a Steam installation, native dialog interaction, or a player's profile.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')

function startFixture() {
  const { app, BaseWindow, dialog, ipcMain, net } = require('electron')
  app.setPath('appData', process.env.SIGIL_TEST_PROFILE)
  app.commandLine.appendSwitch('mute-audio')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  const control = global.offlineTest = { account: null, answer: 0, rejectSave: false }
  // Exercise the real show and paint lifecycle without activating the test window.
  BaseWindow.prototype.show = function () {
    this.setPosition(-16000, -16000)
    this.showInactive()
  }
  const accountReady = new Promise(resolve => { control.identify = resolve })
  const entry = new Promise(resolve => { control.loadEntry = resolve })
  const game = new Promise(resolve => { control.loadGame = resolve })
  const fetch = net.fetch.bind(net)
  net.fetch = async (url, ...args) => {
    if (/\/index-[^/]+\.js$/.test(url)) await entry
    if (/\/mount-[^/]+\.js$/.test(url)) await game
    return fetch(url, ...args)
  }
  dialog.showMessageBox = async (_win, options) => {
    control.lastDialog = options
    return { response: control.answer }
  }
  dialog.showErrorBox = (_title, message) => { throw Error(message) }

  require('../desktop/steam.cjs').createSteamBridge = () => ({
    close() {},
    async run(op) {
      if (op === 'info') {
        await accountReady
        if (!control.account) throw Error('Test Steam client is offline')
        return { appId: 5797700, steamId: control.account, time: 1800000000,
          gameLanguage: control.gameLanguage, uiLanguage: control.uiLanguage }
      }
      if (op === 'list') return { total: 0, rows: [] }
      if (op === 'mine') return null
      throw Error(`Unexpected Steam operation: ${op}`)
    },
  })
  const emit = ipcMain.emit
  ipcMain.emit = function (event, sender, ...args) {
    if (event === 'game:flushed' && control.rejectSave) args[1] = false
    return emit.call(this, event, sender, ...args)
  }
  require('../desktop/main.cjs')
}

async function verify() {
  const { _electron } = require('playwright')
  const temp = process.platform === 'win32' && fs.existsSync('F:/temp/codex') ? 'F:/temp/codex' : require('node:os').tmpdir()
  const profile = fs.mkdtempSync(join(temp, 'sigilwright-offline-'))
  const account = '76561198000000001'
  let electron
  async function launch(client = {}) {
    const steam = client !== null
    electron = await _electron.launch({
      args: [__filename], env: { ...process.env, SIGIL_TEST_PROFILE: profile, XDG_DATA_HOME: profile,
        SteamAppId: steam ? '5797700' : '', SteamGameId: '' },
    })
    electron.context().setDefaultTimeout(30000)
    // A screenshot can itself force a hidden window to paint. Check the
    // window and the menu independently with the entry script still pending.
    const menu = await electron.firstWindow({ timeout: 30000 })
    await menu.locator('#startup-status .entry-wait').waitFor()
    await menu.locator('#startup-status .entry-menu').waitFor()
    await menu.locator('.desk-dial').waitFor()
    assert.ok((await menu.locator('#startup-status .entry-wait').innerText()).trim())
    assert.equal(await menu.locator('#startup-status button:enabled:visible').count(), 0)
    assert.equal(await menu.evaluate(() => !!window.sigilwrightDesktop), !steam)
    await electron.evaluate(({ BaseWindow }) => {
      const win = BaseWindow.getAllWindows()[0]
      if (win.isVisible()) return
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Window hidden during startup')), 10000)
        win.once('show', () => { clearTimeout(timer); resolve() })
      })
    })
    let page = menu
    if (steam) {
      const switched = Promise.all([electron.waitForEvent('window', { timeout: 30000 }), menu.waitForEvent('close')])
      await electron.evaluate((_electron, client) => {
        Object.assign(global.offlineTest, client)
        global.offlineTest.identify()
      }, client)
      page = (await switched)[0]
    }
    await page.locator('.startup-initial .entry-menu').waitFor()
    assert.equal(page.url(), 'sigilwright://game/')
    await electron.evaluate(() => global.offlineTest.loadEntry())
    await page.locator('#startup-message .startup-current').waitFor()
    assert.equal(await page.locator('#startup-status .entry-menu').isVisible(), true)
    assert.equal(await page.locator('#startup-actions button:enabled').count(), 0)
    const startupLanguage = await page.locator('html').getAttribute('lang')
    await electron.evaluate(() => global.offlineTest.loadGame())
    await page.locator('.ts-go:enabled').waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), startupLanguage)
    assert.equal(await page.locator('#startup-status').isVisible(), false)
    assert.equal(await electron.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].contentView.children.length), 1)
    return page
  }
  const setClient = values => electron.evaluate((_electron, values) => { Object.assign(global.offlineTest, values) }, values)
  async function checkLanguage(page, locale, start) {
    await page.waitForFunction(locale => document.documentElement.lang === locale, locale)
    assert.equal(await page.locator('.ts-go').innerText(), start)
  }
  async function chooseLanguage(page, option) {
    await page.locator('.language-toggle').click()
    await page.locator('.language-option' + option).click()
    await page.locator('.language-menu').waitFor({ state: 'detached' })
  }
  const reconnect = page => page.evaluate(() => window.sigilwrightDesktop.reconnectSteam())
  const readSlot = page => page.evaluate(async () => {
    const read = request => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await read(indexedDB.open('sigilwright.saves.v1'))
    try {
      const slot = await read(db.transaction('slots').objectStore('slots').get(1))
      return slot ? { seq: slot.seq, playTime: JSON.parse(slot.root).life.playTime } : null
    } finally { db.close() }
  })
  try {
    await launch(null)
    await electron.close()
    const offline = await launch()
    const owner = join(profile, 'Sigilwright', 'steam-profile-owner')
    assert.equal(fs.existsSync(owner), false)
    assert.equal(await offline.evaluate(() => !!window.sigilwrightDesktop.cloud || !!window.sigilwrightDesktop.steam), false)
    assert.equal(await reconnect(offline), 'unavailable')
    await offline.locator('.ts-go').click()
    await offline.locator('.title-screen').waitFor({ state: 'detached' })
    await setClient({ account, gameLanguage: 'japanese', uiLanguage: 'russian', rejectSave: true })
    assert.equal(await reconnect(offline), 'saveFailed')
    await setClient({ rejectSave: false, answer: 1 })
    assert.equal(await reconnect(offline), 'cancelled')
    assert.equal(fs.existsSync(owner), false)
    const offlineSlot = await readSlot(offline)
    assert.ok(offlineSlot?.seq > 0)
    await setClient({ answer: 0 })
    const next = electron.waitForEvent('window', { timeout: 30000 })
    await offline.getByRole('button', { name: /每周试炼|Weekly Trial|毎週の試練|Еженедельное испытание/i }).click()
    const online = await next
    await online.locator('.weekly-modal').waitFor()
    await online.waitForFunction(() => !location.hash)
    assert.equal(await online.evaluate(() => !!window.sigilwrightDesktop.cloud && !!window.sigilwrightDesktop.steam), true)
    assert.equal(await readSlot(online), null)
    assert.equal(fs.readFileSync(owner, 'utf8'), account)
    await checkLanguage(online, 'ja-JP', 'はじめる')
    await electron.close()

    const russian = await launch({ account, gameLanguage: 'russian', uiLanguage: 'english' })
    await checkLanguage(russian, 'ru-RU', 'Начать')
    await chooseLanguage(russian, '[lang="en-US"]')
    await checkLanguage(russian, 'en-US', 'Start')
    await electron.close()

    const manual = await launch({ account, gameLanguage: 'japanese' })
    await checkLanguage(manual, 'en-US', 'Start')
    await chooseLanguage(manual, '[data-steam]')
    await checkLanguage(manual, 'ja-JP', 'はじめる')
    await electron.close()

    const automatic = await launch({ account, uiLanguage: 'russian' })
    await checkLanguage(automatic, 'ru-RU', 'Начать')
    await electron.close()
    electron = undefined

    const resumed = await launch()
    const restoredSlot = await readSlot(resumed)
    assert.ok(restoredSlot.seq >= offlineSlot.seq)
    assert.ok(restoredSlot.playTime >= offlineSlot.playTime)
    assert.equal(await reconnect(resumed), 'unavailable')
    const reportPath = join(profile, 'Sigilwright', 'last-renderer-exit.json')
    assert.equal(fs.existsSync(reportPath), false)
    // Playwright's Page stays crashed. Wait for the recovered game's title
    // controls on the original WebContents before asking it to save and close.
    const recovered = await electron.evaluate(({ BaseWindow }) => new Promise((resolve, reject) => {
      const contents = BaseWindow.getAllWindows()[0].contentView.children[0].webContents
      const partition = contents.session
      const timer = setTimeout(() => reject(Error('Renderer did not reload')), 30000)
      contents.once('did-finish-load', () => {
        contents.executeJavaScript(`new Promise(resolve => {
          const check = () => document.querySelector('.ts-go:enabled') ? resolve(!!window.sigilwrightDesktop.reconnectSteam) : setTimeout(check, 50)
          check()
        })`).then(offline => {
          clearTimeout(timer)
          resolve(offline && contents.session === partition)
        }, reject)
      })
      contents.forcefullyCrashRenderer()
    }))
    assert.equal(recovered, true)
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    assert.equal(report.version, require('../package.json').version)
    assert.ok(['crashed', 'killed'].includes(report.reason))
    const prompt = await electron.evaluate(() => global.offlineTest.lastDialog)
    assert.equal(prompt.type, 'error')
    assert.ok(prompt.detail.includes(`${report.reason} (${report.exitCode})`))
    console.log('Verified the startup menu, Steam language changes and overrides, offline launch, failed retry, save failure, cancelled switch, account entry, offline persistence and renderer recovery.')
  } finally {
    try { await electron?.close() }
    finally { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 4 }) }
  }
}

if (process.versions.electron) startFixture()
else verify().catch(error => { console.error(error); process.exitCode = 1 })
