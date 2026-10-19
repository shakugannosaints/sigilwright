import { createStartupGuard } from './ui/startupGuard'
const guard=createStartupGuard()
guard.phase('loading-game-module')
void import('./ui/mount').then(module=>{guard.phase('game-module-loaded');module.mountGame(guard)}).catch(error=>guard.fail(error))
