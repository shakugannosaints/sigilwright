import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { saveSlotKey } from '../src/core/save/slots'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

describe('speedrun save creation and offline boundaries', () => {
  const values = new Map<string, string>()
  const documentEvents = new EventTarget(), windowEvents = new EventTarget()
  let hidden = false, failKey: string | undefined
  let runtime: typeof import('../src/ui/runtime')
  let ui: typeof import('../src/ui/store')
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  beforeAll(async () => {
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => { if (k === failKey) throw new Error('quota'); values.set(k, v) },
      removeItem: (k: string) => { values.delete(k) },
    })
    vi.stubGlobal('window', {
      setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
      clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
      addEventListener: windowEvents.addEventListener.bind(windowEvents),
      removeEventListener: windowEvents.removeEventListener.bind(windowEvents),
    })
    vi.stubGlobal('document', {
      documentElement: { lang: 'zh-CN' },
      get hidden() { return hidden },
      get visibilityState() { return hidden ? 'hidden' : 'visible' },
      addEventListener: documentEvents.addEventListener.bind(documentEvents),
      removeEventListener: documentEvents.removeEventListener.bind(documentEvents),
    })
    runtime = await import('../src/ui/runtime')
    ui = await import('../src/ui/store')
  })
  beforeEach(() => {
    failKey = undefined; hidden = false
    runtime.stopLoop()
    runtime.switchSaveSlot(1)
    values.clear()
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'] })
    vi.setSystemTime(1000000)
    runtime.replaceGame(new Game())
    runtime.setCinematicPaused(false)
  })
  afterEach(() => { runtime.stopLoop(); vi.useRealTimers() })
  afterAll(() => { errors.mockRestore(); vi.unstubAllGlobals() })
  const visibility = (next: boolean) => { hidden = next; documentEvents.dispatchEvent(new Event('visibilitychange')) }
  const deployed = () => {
    const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc
    const did = runtime.game.createDesign('产出', doc)
    const node = runtime.game.addNode('sigil', 0, 0, did)!
    runtime.game.connect(node, 'fire', 'n1', 'in')
  }
  it('settles a repeated hidden/pagehide sequence once and restores a bfcache entry once', () => {
    deployed(); ui.useUI.getState().setView('blueprint'); runtime.startLoop()
    vi.advanceTimersByTime(1000)
    visibility(true)
    const before = runtime.game.state.life.playTime
    vi.advanceTimersByTime(10000)
    visibility(true); windowEvents.dispatchEvent(new Event('pagehide'))
    vi.advanceTimersByTime(10000)
    hidden = false
    const shown = new Event('pageshow'); Object.defineProperty(shown, 'persisted', { value: true })
    windowEvents.dispatchEvent(shown)
    const restored = runtime.game.state.life.playTime
    expect(restored - before).toBeCloseTo(20, 5)
    visibility(false); windowEvents.dispatchEvent(shown)
    expect(runtime.game.state.life.playTime).toBe(restored)
  })
  it('suspends pagehide even when the browser still reports a visible document', () => {
    deployed(); ui.useUI.getState().setView('blueprint'); runtime.startLoop()
    vi.advanceTimersByTime(1000)
    windowEvents.dispatchEvent(new Event('pagehide'))
    const before = runtime.game.state.life.playTime
    vi.advanceTimersByTime(20000)
    expect(runtime.game.state.life.playTime).toBe(before)
    const shown = new Event('pageshow'); Object.defineProperty(shown, 'persisted', { value: true })
    windowEvents.dispatchEvent(shown)
    expect(runtime.game.state.life.playTime - before).toBeCloseTo(20, 5)
  })
  it('excludes a cinematic and its hidden interval from ordinary production and time', () => {
    deployed(); ui.useUI.getState().setView('blueprint'); runtime.startLoop()
    vi.advanceTimersByTime(1000)
    const mana = runtime.game.state.res.mana, playTime = runtime.game.state.life.playTime
    runtime.setCinematicPaused(true)
    vi.advanceTimersByTime(4000); visibility(true); vi.advanceTimersByTime(120000); visibility(false)
    vi.advanceTimersByTime(4000)
    expect(runtime.game.state.res.mana.eq(mana)).toBe(true)
    expect(runtime.game.state.life.playTime).toBe(playTime)
    runtime.setCinematicPaused(false); vi.advanceTimersByTime(1000)
    expect(runtime.game.state.life.playTime - playTime).toBeCloseTo(1, 5)
    expect(runtime.game.state.res.mana.gt(mana)).toBe(true)
  })
  it('lets the waiting title choose its initial mode even after idle autosave', () => {
    runtime.game.tick(30)
    runtime.saveNow()
    expect(runtime.canCreateActiveSave()).toBe(true)
    expect(runtime.createSaveSlot(1, 'speedrun')).toEqual({ ok: true })
    expect(runtime.game.state.speedrun!.elapsed).toBe(0)
    expect(runtime.canCreateActiveSave()).toBe(false)
    expect(deserialize(values.get(saveSlotKey(1))!).speedrun).toBeDefined()
    expect(runtime.createSaveSlot(1, 'normal')).toEqual({ ok: false, reason: 'occupied' })
  })
  it('requires a new empty slot and keeps all other saves and modes unchanged', () => {
    runtime.game.state.res.mana = new Decimal(42)
    expect(runtime.createSaveSlot(1, 'speedrun')).toEqual({ ok: false, reason: 'occupied' })
    expect(runtime.createSaveSlot(2, 'speedrun')).toEqual({ ok: true })
    runtime.game.tick(3)
    runtime.game.state.res.mana = new Decimal(84)
    expect(runtime.createSaveSlot(3, 'normal')).toEqual({ ok: true })
    expect(runtime.game.state.speedrun).toBeUndefined()
    const raw2 = values.get(saveSlotKey(2))
    expect(runtime.createSaveSlot(2, 'normal')).toEqual({ ok: false, reason: 'occupied' })
    expect(values.get(saveSlotKey(2))).toBe(raw2)
    runtime.switchSaveSlot(1)
    expect(runtime.game.state.res.mana.eq(42)).toBe(true)
    runtime.switchSaveSlot(2)
    expect(runtime.game.state.speedrun!.elapsed).toBe(3)
    expect(runtime.game.state.res.mana.eq(84)).toBe(true)
  })
  it('keeps the current game when creating the target fails to persist', () => {
    failKey = saveSlotKey(2)
    const original = runtime.game
    expect(runtime.createSaveSlot(2, 'speedrun')).toEqual({ ok: false, reason: 'storage' })
    expect(runtime.game).toBe(original)
    expect(runtime.activeSaveSlot()).toBe(1)
    expect(runtime.game.state.speedrun).toBeUndefined()
  })
  it('skips absent time on load and on slot switching, while normal saves retain it', () => {
    const state = newState(Date.now() - 3600000, 'speedrun')
    const g = new Game(state)
    const did = g.createDesign('炎', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc)
    const node = g.addNode('sigil', 0, 0, did)!
    g.connect(node, 'fire', 'n1', 'in')
    values.set(saveSlotKey(2), serialize(g.state))
    runtime.switchSaveSlot(2)
    expect(runtime.game.state.speedrun!.elapsed).toBe(0)
    expect(runtime.game.state.life.playTime).toBe(0)
    expect(runtime.game.state.res.mana.eq(0)).toBe(true)
    runtime.game.state.lastSeen = Date.now() - 3600000
    expect(runtime.applyOffline()).toBeNull()
    expect(runtime.game.state.speedrun!.elapsed).toBe(0)
    runtime.createSaveSlot(3, 'normal')
    deployed()
    runtime.game.state.lastSeen = Date.now() - 3600000
    expect(runtime.applyOffline()?.seconds).toBe(3600)
    expect(runtime.game.state.res.mana.gt(0)).toBe(true)
    expect(runtime.game.state.life.playTime).toBe(3600)
  })
  it('pauses hidden tabs, includes short foreground time, and resumes without an offline report', () => {
    runtime.createSaveSlot(1, 'speedrun')
    deployed()
    const report = vi.fn(), off = runtime.onOfflineReport(report)
    ui.useUI.getState().setView('blueprint')
    runtime.startLoop()
    vi.advanceTimersByTime(2350)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(2.3)
    visibility(true)
    const mana = runtime.game.state.res.mana.toString(), count = runtime.game.state.speedrun!.steps.length
    vi.advanceTimersByTime(3600000)
    expect(runtime.game.state.res.mana.toString()).toBe(mana)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(2.35)
    expect(runtime.game.state.speedrun!.steps.length).toBe(count)
    visibility(false)
    vi.advanceTimersByTime(700)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(3)
    expect(runtime.game.state.res.mana.gt(mana)).toBe(true)
    expect(report).not.toHaveBeenCalled()
    off()
    runtime.stopLoop()
    vi.advanceTimersByTime(5000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(3)
  })
  it('keeps incomplete drawing drafts out of the operation history during autosaves and slot changes', async () => {
    runtime.createSaveSlot(1, 'speedrun')
    const { useStudio } = await import('../src/ui/studio/studioStore')
    useStudio.getState().load()
    useStudio.getState().commit(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: 0 }).doc)
    runtime.saveNow()
    runtime.switchSaveSlot(2)
    runtime.switchSaveSlot(1)
    expect(runtime.game.state.speedrun!.steps).toHaveLength(1)
    expect(useStudio.getState().doc.shapes).toHaveLength(1)
  })
  it('pauses settings at the exact opening boundary, including production and automation', () => {
    runtime.createSaveSlot(1, 'speedrun')
    deployed()
    ui.useUI.getState().setView('blueprint')
    runtime.startLoop()
    vi.advanceTimersByTime(2350)
    ui.useUI.getState().setModal({ kind: 'settings' })
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(2.35)
    const tick = vi.spyOn(runtime.game, 'tick')
    const mana = runtime.game.state.res.mana.toString(), count = runtime.game.state.speedrun!.steps.length
    const playTime = runtime.game.state.life.playTime
    vi.advanceTimersByTime(60000)
    expect(tick).not.toHaveBeenCalled()
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(2.35)
    expect(runtime.game.state.res.mana.toString()).toBe(mana)
    expect(runtime.game.state.life.playTime).toBe(playTime)
    expect(runtime.game.state.speedrun!.steps.length).toBe(count)
    expect(deserialize(values.get(saveSlotKey(1))!).speedrun!.elapsed).toBeCloseTo(2.35)
    ui.useUI.getState().setModal(null)
    vi.advanceTimersByTime(700)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(3)
    expect(runtime.game.state.res.mana.gt(mana)).toBe(true)
    tick.mockRestore()
  })
  it('keeps direct records and save management paused across tab hiding and modal transitions', () => {
    runtime.createSaveSlot(1, 'speedrun')
    deployed()
    ui.useUI.getState().setView('blueprint')
    runtime.startLoop()
    vi.advanceTimersByTime(1000)
    ui.useUI.getState().setModal({ kind: 'speedrun' })
    vi.advanceTimersByTime(50)
    visibility(true)
    vi.advanceTimersByTime(3600000)
    visibility(false)
    ui.useUI.getState().setModal({ kind: 'settings', tab: 'save' })
    vi.advanceTimersByTime(5000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(1)
    ui.useUI.getState().setModal(null)
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(1.95)
  })
  it('continues normal saves on the title and resumes replaced speedrun saves only after entering play', () => {
    deployed()
    ui.useUI.getState().setView('blueprint')
    runtime.startLoop()
    ui.useUI.getState().setModal({ kind: 'settings' })
    vi.advanceTimersByTime(2000)
    expect(runtime.game.state.life.playTime).toBeCloseTo(2)
    expect(runtime.game.state.res.mana.gt(0)).toBe(true)
    ui.useUI.getState().setView('title')
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.life.playTime).toBeCloseTo(3)
    runtime.replaceGame(new Game(newState(Date.now(), 'speedrun')))
    expect(ui.useUI.getState().modal).toBeNull()
    expect(ui.useUI.getState().view).toBe('title')
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBe(0)
    ui.useUI.getState().setView('blueprint')
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(1)
  })
  it('keeps a new speedrun paused on the title, then times foreground gameplay including drawing', () => {
    runtime.createSaveSlot(1, 'speedrun')
    deployed()
    expect(ui.useUI.getState().view).toBe('title')
    runtime.startLoop()
    const tick = vi.spyOn(runtime.game, 'tick')
    vi.advanceTimersByTime(60000)
    expect(tick).not.toHaveBeenCalled()
    expect(runtime.game.state.speedrun!.elapsed).toBe(0)
    expect(runtime.game.state.res.mana.eq(0)).toBe(true)
    expect(deserialize(values.get(saveSlotKey(1))!).speedrun!.elapsed).toBe(0)
    ui.useUI.getState().setView('blueprint')
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(1)
    ui.useUI.getState().setView('studio')
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(2)
    expect(runtime.game.state.res.mana.gt(0)).toBe(true)
    tick.mockRestore()
  })
  it('remains paused after closing title settings, including hiding and returning to the page', () => {
    runtime.createSaveSlot(1, 'speedrun')
    ui.useUI.getState().setView('blueprint')
    runtime.startLoop()
    vi.advanceTimersByTime(2350)
    ui.useUI.getState().setModal({ kind: 'settings' })
    ui.useUI.getState().setView('title')
    ui.useUI.getState().setModal(null)
    vi.advanceTimersByTime(60000)
    visibility(true)
    vi.advanceTimersByTime(3600000)
    visibility(false)
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(2.35)
    ui.useUI.getState().setView('blueprint')
    vi.advanceTimersByTime(1000)
    expect(runtime.game.state.speedrun!.elapsed).toBeCloseTo(3.3)
  })
})
