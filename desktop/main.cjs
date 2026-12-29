const { app, BaseWindow, Menu, WebContentsView, dialog, ipcMain, net, powerMonitor, protocol, screen, session, shell } = require('electron')
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { isAbsolute, join, relative, resolve } = require('node:path')
const { homedir } = require('node:os')
const { pathToFileURL } = require('node:url')
const { version } = require('../package.json')
const { createSteamBridge } = require('./steam.cjs')
const { createCloud } = require('./cloud.cjs')
const { messages, isLocale, systemLocale, steamLocale } = require('./locale.cjs')

const origin = 'sigilwright://game/'
const root = join(__dirname, '..', 'dist')
const installDir = join(process.resourcesPath, '..')
const launchedBySteam = process.env.SteamAppId === '5797700' || process.env.SteamGameId === '5797700'
if (launchedBySteam && process.platform === 'win32') {
  // Steam hooks the game's process, so its D3D swap chain must be in that process.
  app.commandLine.appendSwitch('in-process-gpu')
  app.commandLine.appendSwitch('disable-direct-composition')
}
app.setName('Sigilwright')
const profileArg = process.argv.find(arg => arg.startsWith('--user-data-dir='))
const profile = profileArg ? resolve(profileArg.slice('--user-data-dir='.length)) : join(app.getPath('appData'), 'Sigilwright')
mkdirSync(profile, { recursive: true })
app.setPath('userData', profile)
if (process.platform === 'win32') app.setAppUserModelId('Sigilwright')
protocol.registerSchemesAsPrivileged([{ scheme: 'sigilwright', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true,
} }])

function setting(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) return {}; throw error }
}

if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(async () => {
  const serveGame = request => {
    const url = new URL(request.url)
    if (url.host !== 'game') return new Response(null, { status: 404 })
    let pathname
    try { pathname = decodeURIComponent(url.pathname) } catch { return new Response(null, { status: 400 }) }
    if (pathname.includes('\\') || pathname.includes(':') || pathname.includes('\0')) return new Response(null, { status: 400 })
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
    const subpath = relative(root, file)
    if (subpath.startsWith('..') || isAbsolute(subpath)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).href)
  }
  const settingsPath = join(profile, 'window.json')
  const saved = setting(settingsPath)
  const area = screen.getDisplayMatching(saved.bounds ?? screen.getPrimaryDisplay().workArea).workArea
  const width = Math.min(area.width, Math.max(840, saved.bounds?.width ?? 1440))
  const height = Math.min(area.height, Math.max(540, saved.bounds?.height ?? 900))
  const x = Math.max(area.x, Math.min(saved.bounds?.x ?? area.x + Math.floor((area.width - width) / 2), area.x + area.width - width))
  const y = Math.max(area.y, Math.min(saved.bounds?.y ?? area.y + Math.floor((area.height - height) / 2), area.y + area.height - height))
  Menu.setApplicationMenu(null)
  const steamDir = process.platform === 'darwin' ? join(installDir, 'MacOS') : join(process.resourcesPath, 'steam')
  const steamHelper = join(steamDir, process.platform === 'win32' ? 'SigilwrightSteam.exe' : 'SigilwrightSteam')
  const steam = (existsSync(steamHelper) || launchedBySteam) ? createSteamBridge(steamHelper, installDir) : undefined
  const identifyAccount = steam && !profileArg && launchedBySteam
  let locale = isLocale(saved.locale) ? saved.locale : systemLocale(app.getLocale())
  const initialCopy = messages[locale]
  const win = new BaseWindow({ width, height, x, y, minWidth: Math.min(840, width), minHeight: Math.min(540, height),
    title: identifyAccount ? `${initialCopy.title} · ${initialCopy.connecting}` : initialCopy.title,
    backgroundColor: '#0b0e1a', show: false, icon: join(__dirname, 'icon.png'),
  })
  let contents, activeView, startupView
  const trusted = event => event.sender === contents && event.senderFrame?.url.startsWith(origin)
  let closing = false, closedCleanly = false, rendererReady = false, request = 0, settle
  let switching = false, pendingExit
  // A dead renderer cannot show the in-page recovery screen. Defer the native
  // prompt until any close or Steam switch finishes and the active view is known.
  async function recoverRenderer() {
    if (!pendingExit || closing || switching || closedCleanly || win.isDestroyed()) return
    const { source, reason, exitCode } = pendingExit
    pendingExit = undefined
    if (source !== contents || source.isDestroyed()) return
    const copy = messages[locale]
    const { response } = await dialog.showMessageBox(win, { type: 'error', message: copy.rendererExit,
      detail: `${copy.rendererDetail}\n\n${reason} (${exitCode})`, buttons: copy.rendererButtons, defaultId: 0, cancelId: 0 })
    if (win.isDestroyed() || source !== contents || source.isDestroyed()) return
    if (response === 0) source.reload()
    else win.close()
  }
  function flushRenderer(stopping) {
    if (!rendererReady) return Promise.resolve(false)
    let timer
    return new Promise(resolve => {
      settle = resolve
      timer = setTimeout(() => resolve(false), 10000)
      contents.send('game:flush', ++request, stopping)
    }).finally(() => { clearTimeout(timer); settle = undefined })
  }
  win.on('close', async event => {
    if (closedCleanly) return
    event.preventDefault()
    if (closing || switching) return
    closing = true
    try {
      if (rendererReady) {
        const ok = await flushRenderer(true)
        if (pendingExit) return
        if (!ok) {
          const copy = messages[locale]
          const result = await dialog.showMessageBox(win, { type: 'warning',
            message: copy.saveUnconfirmed, buttons: copy.closeButtons, defaultId: 0, cancelId: 0 })
          if (result.response === 0) return
        }
      }
      try { writeFileSync(settingsPath, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullscreen: win.isFullScreen(), locale })) }
      catch (error) { console.error(error) }
      closedCleanly = true
      win.close()
    } finally { closing = false; void recoverRenderer() }
  })
  win.once('closed', () => {
    startupView?.webContents.close()
    contents?.close()
  })
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus() })
  if (steam) app.once('will-quit', () => steam.close())
  function showWindow() {
    if (saved.maximized) win.maximize()
    if (saved.fullscreen) win.setFullScreen(true)
    win.show()
  }

  // The first Steam account inherits the existing desktop profile. Later
  // accounts use separate storage partitions and Auto-Cloud directories.
  let cloud, offline = false
  async function readSteamAccount() {
    try {
      const info = await steam.run('info')
      if (typeof info.steamId === 'string' && /^\d{17}$/.test(info.steamId)) return info
    } catch (error) { console.warn('[steam account]', error.message) }
    return null
  }
  function accountStorage(info) {
    const { steamId } = info
    const ownerPath = join(profile, 'steam-profile-owner')
    try { writeFileSync(ownerPath, steamId, { flag: 'wx' }) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    const partition = readFileSync(ownerPath, 'utf8') === steamId ? undefined : 'persist:steam-' + steamId
    const dataHome = process.env.XDG_DATA_HOME
    const cloudProfile = process.platform === 'linux'
      ? join(dataHome && isAbsolute(dataHome) ? dataHome : join(homedir(), '.local', 'share'), 'Sigilwright')
      : profile
    return { partition, cloud: createCloud(join(cloudProfile, 'SteamCloud', steamId)), locale: steamLocale(info) }
  }
  function createGameView({ partition, locale }) {
    const gameSession = partition ? session.fromPartition(partition) : session.defaultSession
    if (!gameSession.protocol.isProtocolHandled('sigilwright')) gameSession.protocol.handle('sigilwright', serveGame)
    const view = new WebContentsView({ webPreferences: {
        preload: join(__dirname, 'preload.cjs'), session: gameSession,
        additionalArguments: [
          ...(offline ? ['--sigilwright-offline'] : steam ? ['--sigilwright-steam'] : []),
          ...(cloud ? ['--sigilwright-cloud'] : []),
          ...(locale ? ['--sigilwright-steam-locale=' + locale] : []),
        ],
        sandbox: true, contextIsolation: true, nodeIntegration: false,
      },
    })
    const contents = view.webContents
    view.setBackgroundColor('#0b0e1a')
    contents.on('will-navigate', (event, url) => { if (!url.startsWith(origin)) event.preventDefault() })
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url).catch(console.error)
      return { action: 'deny' }
    })
    contents.on('before-input-event', (event, input) => {
      if (input.key === 'F5' || (input.control && ['r', '+', '-', '=','0'].includes(input.key.toLowerCase()))) event.preventDefault()
    })
    const download = (_event, item, source) => {
      if (source === contents) item.setSaveDialogOptions({ defaultPath: item.getFilename() })
    }
    gameSession.on('will-download', download)
    contents.once('destroyed', () => gameSession.off('will-download', download))

    contents.on('page-title-updated', (_event, title) => { if (contents === activeView?.webContents) win.setTitle(title) })
    contents.on('did-start-loading', () => { if (contents === activeView?.webContents) rendererReady = false })
    contents.on('render-process-gone', (_event, { reason, exitCode }) => {
      if (contents !== activeView?.webContents || closedCleanly || win.isDestroyed()) return
      rendererReady = false
      settle?.(false)
      const report = { at: new Date().toISOString(), version, electron: process.versions.electron,
        platform: process.platform, reason, exitCode }
      try { writeFileSync(join(profile, 'last-renderer-exit.json'), JSON.stringify(report, null, 2)) }
      catch (error) { console.error('[renderer exit]', report, error) }
      pendingExit = { source: contents, reason, exitCode }
      void recoverRenderer()
    })
    return view
  }

  const fitGame = () => {
    const [width, height] = win.getContentSize()
    startupView?.setBounds({ x: 0, y: 0, width, height })
    activeView?.setBounds({ x: 0, y: 0, width, height })
  }
  win.on('resize', fitGame)
  // A hidden BaseWindow can suspend painting. Subscribe for just one frame
  // to start the compositor, without making launch depend on frame delivery.
  function waitForMenuFrame(source) {
    return new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer)
        if (!source.isDestroyed()) source.endFrameSubscription()
        resolve()
      }
      const timer = setTimeout(finish, 2000)
      source.beginFrameSubscription(finish)
    })
  }
  async function showStartupMenu() {
    // No player partition is safe to open yet. Use only the self-contained
    // first frame, with scripts disabled and no preload or persistent storage.
    startupView = new WebContentsView({ webPreferences: {
      partition: 'startup', sandbox: true, javascript: false,
    } })
    startupView.setBackgroundColor('#0b0e1a')
    win.contentView.addChildView(startupView)
    fitGame()
    const html = readFileSync(join(root, 'index.html'), 'utf8')
      .replace('<html lang="zh-CN">', `<html lang="${locale}" data-desktop data-steam>`)
    await startupView.webContents.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    await waitForMenuFrame(startupView.webContents)
    if (!win.isDestroyed()) showWindow()
  }
  async function revealGameMenu() {
    await waitForMenuFrame(contents)
    if (win.isDestroyed()) return
    if (startupView) {
      win.contentView.removeChildView(startupView)
      startupView.webContents.close()
      startupView = undefined
    } else showWindow()
  }
  // Only the first navigation needs to open the window. Reloads and Steam
  // reconnects reuse it without restoring the initial window bounds.
  let menuShown
  const showGameMenu = () => menuShown ??= revealGameMenu()
  ipcMain.handle('game:menu', event => {
    if (trusted(event)) return showGameMenu()
  })
  async function loadGame(storage, weekly = false) {
    const previous = activeView
    const previousCloud = cloud
    const wasOffline = offline
    const wasReady = rendererReady
    cloud = storage.cloud
    offline = storage.partition === 'persist:steam-offline'
    try {
      activeView = createGameView(storage)
      contents = activeView.webContents
      rendererReady = false
      if (!previous) win.contentView.addChildView(activeView, 0)
      fitGame()
      await contents.loadURL(weekly ? origin + '#weekly' : origin)
      // Also expose the static error page if the preload didn't run.
      await showGameMenu()
    } catch (error) {
      if (activeView !== previous && !activeView.webContents.isDestroyed()) activeView.webContents.close()
      activeView = previous
      contents = previous?.webContents
      cloud = previousCloud
      offline = wasOffline
      rendererReady = wasReady
      if (win.isDestroyed()) return
      throw error
    }
    if (win.isDestroyed()) return
    if (previous) {
      win.contentView.addChildView(activeView)
      win.contentView.removeChildView(previous)
      previous.webContents.close()
    }
    win.setTitle(contents.getTitle() || messages[locale].title)
    if (win.isFocused()) contents.focus()
  }
  if (steam) {
    ipcMain.handle('game:steam', (event, op, value) => {
      if (!trusted(event) || offline) throw new Error('Invalid Steam caller')
      return steam.run(op, value)
    })
  }
  ipcMain.handle('game:cloud', (event, op, slot, value) => {
    if (!trusted(event) || !cloud) throw new Error('Invalid cloud caller')
    return cloud(op, slot, value)
  })
  ipcMain.handle('game:fullscreen', (event, enabled) => {
    if (!trusted(event) || typeof enabled !== 'boolean') return false
    win.setFullScreen(enabled)
    return win.isFullScreen()
  })
  ipcMain.handle('game:is-fullscreen', event => trusted(event) && win.isFullScreen())
  ipcMain.on('game:locale', (event, value) => { if (trusted(event) && isLocale(value)) locale = value })
  ipcMain.on('game:quit', event => { if (trusted(event)) win.close() })
  ipcMain.on('game:ready', event => { if (trusted(event)) rendererReady = true })
  for (const state of ['suspend', 'resume']) powerMonitor.on(state, () => {
    if (rendererReady && !contents.isDestroyed()) contents.send('game:power', state)
  })
  ipcMain.on('game:flushed', (event, id, ok) => { if (id === request && trusted(event)) settle?.(ok === true) })
  if (identifyAccount) ipcMain.handle('game:reconnect-steam', async event => {
    if (!trusted(event) || !offline || switching || closing) return 'cancelled'
    switching = true
    try {
      const account = await readSteamAccount()
      if (!account) return 'unavailable'
      if (!await flushRenderer(false)) return 'saveFailed'
      const copy = messages[locale]
      const answer = await dialog.showMessageBox(win, { type: 'question',
        message: copy.reconnected, detail: copy.reconnectDetail, buttons: copy.reconnectButtons, defaultId: 0, cancelId: 1 })
      if (answer.response !== 0) return 'cancelled'
      win.setEnabled(false)
      try {
        const current = await readSteamAccount()
        if (current?.steamId !== account.steamId) return 'unavailable'
        if (!await flushRenderer(false)) return 'saveFailed'
        await loadGame(accountStorage(current), true)
        return 'switching'
      } finally {
        if (!win.isDestroyed()) { win.setEnabled(true); contents?.focus() }
      }
    } finally { switching = false; void recoverRenderer() }
  })

  let storage = {}
  if (identifyAccount) {
    await showStartupMenu()
    while (!win.isDestroyed()) {
      const account = await readSteamAccount()
      if (win.isDestroyed()) return
      if (account) { storage = accountStorage(account); break }
      const copy = messages[locale]
      const answer = await dialog.showMessageBox(win, { type: 'warning',
        message: copy.disconnected, detail: copy.offlineDetail, buttons: copy.offlineButtons, defaultId: 0, cancelId: 0 })
      if (answer.response === 0) { storage = { partition: 'persist:steam-offline' }; break }
    }
  }
  if (!win.isDestroyed()) await loadGame(storage)
}).catch(error => {
  dialog.showErrorBox('Sigilwright', String(error))
  app.quit()
})

app.on('window-all-closed', () => app.quit())
