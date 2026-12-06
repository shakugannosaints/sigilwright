const { app, BaseWindow, Menu, WebContentsView, dialog, ipcMain, net, powerMonitor, protocol, screen, session, shell } = require('electron')
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { isAbsolute, join, relative, resolve } = require('node:path')
const { homedir } = require('node:os')
const { pathToFileURL } = require('node:url')
const { createSteamBridge } = require('./steam.cjs')
const { createCloud } = require('./cloud.cjs')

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
  const zh = app.getLocale().startsWith('zh')
  const title = zh ? '法阵工学' : 'Sigilwright'
  // Show the native window while Steam identifies the save partition. Only the
  // game view needs to wait for the account, and it uses this same window.
  const win = new BaseWindow({ width, height, x, y, minWidth: Math.min(840, width), minHeight: Math.min(540, height),
    title: identifyAccount ? `${title} · ${zh ? '正在连接 Steam' : 'Connecting to Steam'}` : title,
    backgroundColor: '#0b0e1a', show: false, icon: join(__dirname, 'icon.png'),
  })
  let contents, activeView
  const trusted = event => event.sender === contents && event.senderFrame?.url.startsWith(origin)
  let closing = false, closedCleanly = false, rendererReady = false, request = 0, settle
  let switching = false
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
        if (!ok) {
          const result = await dialog.showMessageBox(win, { type: 'warning',
            message: zh ? '未能确认存档已写入' : 'Could not confirm that the save was written',
            buttons: zh ? ['返回游戏', '仍然退出'] : ['Return to game', 'Exit anyway'], defaultId: 0, cancelId: 0 })
          if (result.response === 0) return
        }
      }
      try { writeFileSync(settingsPath, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullscreen: win.isFullScreen() })) }
      catch (error) { console.error(error) }
      closedCleanly = true
      win.close()
    } finally { closing = false }
  })
  win.once('closed', () => contents?.close())
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus() })
  if (steam) app.once('will-quit', () => steam.close())
  if (saved.maximized) win.maximize()
  if (saved.fullscreen) win.setFullScreen(true)
  win.show()

  // The first Steam account inherits the existing desktop profile. Later
  // accounts use separate storage partitions and Auto-Cloud directories.
  let cloud, offline = false
  async function readSteamId() {
    try {
      const { steamId } = await steam.run('info')
      if (typeof steamId === 'string' && /^\d{17}$/.test(steamId)) return steamId
    } catch (error) { console.warn('[steam account]', error.message) }
    return null
  }
  function accountStorage(steamId) {
    const ownerPath = join(profile, 'steam-profile-owner')
    try { writeFileSync(ownerPath, steamId, { flag: 'wx' }) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    const partition = readFileSync(ownerPath, 'utf8') === steamId ? undefined : 'persist:steam-' + steamId
    const dataHome = process.env.XDG_DATA_HOME
    const cloudProfile = process.platform === 'linux'
      ? join(dataHome && isAbsolute(dataHome) ? dataHome : join(homedir(), '.local', 'share'), 'Sigilwright')
      : profile
    return { partition, cloud: createCloud(join(cloudProfile, 'SteamCloud', steamId)) }
  }
  function createGameView(partition) {
    const gameSession = partition ? session.fromPartition(partition) : session.defaultSession
    if (!gameSession.protocol.isProtocolHandled('sigilwright')) gameSession.protocol.handle('sigilwright', serveGame)
    const view = new WebContentsView({ webPreferences: {
        preload: join(__dirname, 'preload.cjs'), session: gameSession,
        additionalArguments: [...(offline ? ['--sigilwright-offline'] : steam ? ['--sigilwright-steam'] : []), ...(cloud ? ['--sigilwright-cloud'] : [])],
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
    contents.on('render-process-gone', () => { if (contents === activeView?.webContents) { rendererReady = false; settle?.(false) } })
    return view
  }

  const fitGame = () => {
    const [width, height] = win.getContentSize()
    activeView?.setBounds({ x: 0, y: 0, width, height })
  }
  win.on('resize', fitGame)
  async function loadGame(storage, weekly = false) {
    const previous = activeView
    const previousCloud = cloud
    const wasOffline = offline
    const wasReady = rendererReady
    cloud = storage.cloud
    offline = storage.partition === 'persist:steam-offline'
    try {
      activeView = createGameView(storage.partition)
      contents = activeView.webContents
      rendererReady = false
      if (!previous) win.contentView.addChildView(activeView)
      fitGame()
      await contents.loadURL(weekly ? origin + '#weekly' : origin)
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
    win.setTitle(title)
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
      const id = await readSteamId()
      if (!id) return 'unavailable'
      if (!await flushRenderer(false)) return 'saveFailed'
      const answer = await dialog.showMessageBox(win, { type: 'question',
        message: zh ? '已连接到 Steam。切换到该账号的存档并进入每周试炼？' : 'Connected to Steam. Switch to this account’s saves and open the Weekly Trial?',
        detail: zh ? '本机离线存档将单独保留。' : 'Your local offline saves will be kept separately.',
        buttons: zh ? ['切换存档', '留在离线模式'] : ['Switch saves', 'Stay offline'], defaultId: 0, cancelId: 1 })
      if (answer.response !== 0) return 'cancelled'
      win.setEnabled(false)
      try {
        if (await readSteamId() !== id) return 'unavailable'
        if (!await flushRenderer(false)) return 'saveFailed'
        await loadGame(accountStorage(id), true)
        return 'switching'
      } finally {
        if (!win.isDestroyed()) { win.setEnabled(true); contents?.focus() }
      }
    } finally { switching = false }
  })

  let storage = {}
  if (identifyAccount) {
    while (!win.isDestroyed()) {
      const id = await readSteamId()
      if (win.isDestroyed()) return
      if (id) { storage = accountStorage(id); break }
      const answer = await dialog.showMessageBox(win, { type: 'warning',
        message: zh ? '无法识别当前 Steam 账号' : 'Could not identify the current Steam account',
        detail: zh ? '离线模式使用独立的本机存档。每周试炼、排行榜、Steam 成就同步和云同步暂不可用。点击“每周试炼”可重新连接。' : 'Offline mode uses separate local saves. Weekly Trials, leaderboards, Steam achievement sync and cloud sync are unavailable. Select Weekly Trial to reconnect.',
        buttons: zh ? ['进入离线模式', '重试连接'] : ['Play offline', 'Retry connection'], defaultId: 0, cancelId: 0 })
      if (answer.response === 0) { storage = { partition: 'persist:steam-offline' }; break }
    }
  }
  if (!win.isDestroyed()) await loadGame(storage)
}).catch(error => {
  dialog.showErrorBox('Sigilwright', String(error))
  app.quit()
})

app.on('window-all-closed', () => app.quit())
