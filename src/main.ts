import { createStartupGuard } from './ui/startupGuard'
import { desktop } from './ui/desktop'
import { loadExtendedCatalog } from './i18n/extendedCatalogs'

const guard = createStartupGuard()
async function startGame() {
  if (desktop) await desktop.menuReady
  else if (!document.hidden) {
    // Let the browser paint the menu first. Background tabs can suspend frames.
    await new Promise<void>(resolve => {
      const ready = () => {
        document.removeEventListener('visibilitychange', ready)
        resolve()
      }
      document.addEventListener('visibilitychange', ready)
      requestAnimationFrame(() => setTimeout(ready, 0))
    })
  }
  if (guard.failed) return
  guard.phase('loading-game-module')
  const [module] = await Promise.all([import('./ui/mount'), loadExtendedCatalog(guard.locale)])
  guard.phase('game-module-loaded')
  module.mountGame(guard)
}
void startGame().catch(error => guard.fail(error))
