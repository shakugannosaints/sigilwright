import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { serialize } from '../../src/core/save/save'
import { SAVE_DATABASE } from '../../src/core/save/indexed'
import { SAVE_SLOT_IDS, saveSlotKey } from '../../src/core/save/slots'
import { journalKey, BACKEND_KEY } from '../../src/core/save/parts'

const scenario = new URLSearchParams(location.search).get('case') ?? 'active'
// This fixture runs only on a dedicated local origin; it never shares production player storage.
await new Promise<void>((resolve, reject) => {
  const request = indexedDB.deleteDatabase(SAVE_DATABASE)
  request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); request.onblocked = () => reject(new Error('fixture database in use'))
})
for (const id of SAVE_SLOT_IDS) { localStorage.removeItem(saveSlotKey(id)); localStorage.removeItem(journalKey(id)) }
localStorage.removeItem(BACKEND_KEY)
localStorage.setItem('sigilwright.save.active.v1', '1')
const healthy = new Game(), legacy = JSON.parse(serialize(healthy.state))
healthy.state.res.mana = healthy.state.res.mana.add(222)
healthy.state.life.playTime = 123
legacy.schema = 1
legacy.upgrades = { 'u.echo': 1e9 }
if (scenario === 'invalid') legacy.research = { obsolete: true }
if (scenario === 'schema') legacy.schema = 0
if (scenario === 'healthy') { legacy.upgrades = { 'u.echo': 3 }; legacy.research = ['r.rotcopy'] }
const oldRaw = JSON.stringify(legacy), affected = scenario === 'inactive' ? 2 : 1
localStorage.setItem(saveSlotKey(affected), oldRaw)
localStorage.setItem(saveSlotKey(affected === 1 ? 2 : 1), serialize(healthy.state))
localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ music: 0, sfx: 0, reduceMotion: true, geometrySound: false, guide: false }))
if (scenario === 'no-worker') Object.defineProperty(window, 'Worker', { configurable: true, value: undefined })

const probe = document.createElement('aside')
probe.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:10000;padding:9px;background:#090f1c;color:#d9bb79;font:12px monospace;max-width:360px'
probe.innerHTML = '<button class="btn sm" data-testid="response-test">测试页面响应</button><pre data-testid="legacy-boot-probe" style="white-space:pre-wrap;margin:7px 0 0"></pre>'
document.body.append(probe)
let heartbeats = 0, clicks = 0
probe.querySelector('button')!.addEventListener('click', () => { clicks++ })
const runtime = await import('../../src/ui/runtime')
window.setInterval(() => {
  heartbeats++
  probe.querySelector('pre')!.textContent = JSON.stringify({ scenario, heartbeats, clicks, active: runtime.activeSaveSlot(),
    status: runtime.saveStatus().phase, playable: runtime.canPlaySave(), mana: runtime.game.state.res.mana.toString(),
    rawRetained: localStorage.getItem(saveSlotKey(affected)) === oldRaw,
    slots: runtime.saveSlotInfos().map(info => ({ id: info.id, damaged: info.damaged, loading: !!info.loading, deferred: !!info.deferred })),
  }, null, 2)
}, 100)
await import('../../src/main')
