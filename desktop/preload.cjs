const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sigilwrightDesktop', {
  fullscreen: enabled => ipcRenderer.invoke('game:fullscreen', enabled),
  isFullscreen: () => ipcRenderer.invoke('game:is-fullscreen'),
  quit: () => ipcRenderer.send('game:quit'),
  onPower: listener => ipcRenderer.on('game:power', (_event, state) => listener(state)),
  onQuitRequest: save => {
    ipcRenderer.on('game:flush', async (_event, request) => {
      try {
        await save()
        ipcRenderer.send('game:flushed', request, true)
      } catch {
        ipcRenderer.send('game:flushed', request, false)
      }
    })
    ipcRenderer.send('game:ready')
  },
})
