const { contextBridge, ipcRenderer } = require('electron')

// The inline menu is complete at "interactive", before deferred modules run.
const menuReady = new Promise(resolve => {
  document.addEventListener('readystatechange', () => resolve(ipcRenderer.invoke('game:menu')), { once: true })
})

contextBridge.exposeInMainWorld('sigilwrightDesktop', {
  menuReady,
  steamLocale: process.argv.find(arg => arg.startsWith('--sigilwright-steam-locale='))?.split('=')[1],
  ...(process.argv.includes('--sigilwright-offline') ? {
    reconnectSteam: () => ipcRenderer.invoke('game:reconnect-steam'),
  } : {}),
  ...(process.argv.includes('--sigilwright-steam') ? { steam: {
    info: () => ipcRenderer.invoke('game:steam', 'info'),
    list: (board, from, to) => ipcRenderer.invoke('game:steam', 'list', { board, from, to }),
    mine: board => ipcRenderer.invoke('game:steam', 'mine', { board }),
    submit: (board, score, details, work) => ipcRenderer.invoke('game:steam', 'submit', { board, score, details, work }),
    report: (board, details) => ipcRenderer.invoke('game:steam', 'report', { board, details }),
    download: attachment => ipcRenderer.invoke('game:steam', 'download', attachment),
    achievements: (major, curios, extraCurios, melody) => ipcRenderer.invoke('game:steam', 'achievements', { major, curios, extraCurios, melody }),
  } } : {}),
  ...(process.argv.includes('--sigilwright-cloud') ? { cloud: {
    read: slot => ipcRenderer.invoke('game:cloud', 'read', slot),
    write: (slot, value) => ipcRenderer.invoke('game:cloud', 'write', slot, value),
  } } : {}),
  fullscreen: enabled => ipcRenderer.invoke('game:fullscreen', enabled),
  isFullscreen: () => ipcRenderer.invoke('game:is-fullscreen'),
  setLocale: locale => ipcRenderer.send('game:locale', locale),
  quit: () => ipcRenderer.send('game:quit'),
  onPower: listener => ipcRenderer.on('game:power', (_event, state) => listener(state)),
  onQuitRequest: save => {
    ipcRenderer.on('game:flush', async (_event, request, stopping) => {
      try {
        await save(stopping)
        ipcRenderer.send('game:flushed', request, true)
      } catch {
        ipcRenderer.send('game:flushed', request, false)
      }
    })
    ipcRenderer.send('game:ready')
  },
})
