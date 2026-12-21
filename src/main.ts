import { createStartupGuard } from './ui/startupGuard'
import { loadExtendedCatalog } from './i18n/extendedCatalogs'
const guard=createStartupGuard()
guard.phase('loading-game-module')
void Promise.all([import('./ui/mount'), loadExtendedCatalog(guard.locale)]).then(([module])=>{guard.phase('game-module-loaded');module.mountGame(guard)}).catch(error=>guard.fail(error))
