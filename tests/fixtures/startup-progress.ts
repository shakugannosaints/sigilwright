import { createStartupGuard } from '../../src/ui/startupGuard'
if(!['localhost','127.0.0.1'].includes(location.hostname))throw new Error('Local fixture only')
const guard=createStartupGuard()
guard.phase('loading-game-module')
const preload=document.createElement('link');preload.rel='modulepreload';preload.href='/assets/mount-boot-fixture.js?private=fixture';document.head.append(preload)
Object.assign(window,{startupFixture:{guard,preload,attach(){guard.phase('game-module-loaded');guard.attach({stop(){document.body.dataset.stopped='1'},backup:async()=>({fixture:'backup'})});guard.phase('render-requested')},fail(){guard.fail(new Error('Fixture game initialization failed'))}}})
