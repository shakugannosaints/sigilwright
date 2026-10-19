import { createStartupGuard } from './ui/startupGuard'
const guard=createStartupGuard()
void import('./ui/mount').then(module=>module.mountGame(guard)).catch(error=>guard.fail(error))
