import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState, SCHEMA } from '../src/core/economy/state'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'
import { guideSlotKey, LEGACY_SAVE_KEY, SAVE_SLOT_IDS, saveSlotKey, SaveSlots } from '../src/core/save/slots'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { guideFact, hasGuideFact } from '../src/ui/guide/facts'

function memoryStorage() {
  const values = new Map<string, string>()
  return { values, getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v) }, removeItem: (k: string) => { values.delete(k) } }
}
describe('save slot persistence', () => {
  it('adopts the legacy save in slot 1 without rewriting it', () => {
    const storage = memoryStorage(), state = newState()
    state.res.mana = new Decimal(123)
    const raw = serialize(state)
    storage.setItem(LEGACY_SAVE_KEY, raw)
    const slots = new SaveSlots(storage)
    expect(slots.active).toBe(1)
    expect(slots.read()).toBe(raw)
    expect(slots.list().map(s => s.exists)).toEqual([true, false, false])
    expect(storage.values.size).toBe(1)
  })
  it('keeps three independent saves, names and the last selected slot across reload', () => {
    const storage = memoryStorage(), slots = new SaveSlots(storage)
    for (const id of SAVE_SLOT_IDS) {
      const s = newState(); s.ward = id; s.life.playTime = id * 120; s.res.mana = new Decimal(id * 111)
      slots.write(serialize(s), id)
      slots.rename(id, `分支 ${id}`)
    }
    slots.select(3)
    const reloaded = new SaveSlots(storage)
    expect(reloaded.active).toBe(3)
    expect(reloaded.list().map(s => [s.name, s.ward, s.playTime])).toEqual([['分支 1', 1, 120], ['分支 2', 2, 240], ['分支 3', 3, 360]])
    for (const id of SAVE_SLOT_IDS) expect(deserialize(reloaded.read(id)!).res.mana.toNumber()).toBe(id * 111)
  })
  it('keeps each page autosaving into its own selected slot even when another page switches', () => {
    const storage = memoryStorage(), page1 = new SaveSlots(storage), page2 = new SaveSlots(storage)
    page1.select(2)
    page2.write('page 2 slot 1')
    page1.write('page 1 slot 2')
    expect(page2.active).toBe(1)
    expect(page1.read(1)).toBe('page 2 slot 1')
    expect(page1.read(2)).toBe('page 1 slot 2')
  })
  it('deletes only the requested save and its own tutorial UI record', () => {
    const storage = memoryStorage(), slots = new SaveSlots(storage)
    for (const id of SAVE_SLOT_IDS) { slots.write(serialize(newState()), id); storage.setItem(guideSlotKey(id), '1') }
    slots.remove(2)
    expect(slots.list().map(s => s.exists)).toEqual([true, false, true])
    expect(SAVE_SLOT_IDS.map(id => storage.getItem(guideSlotKey(id)))).toEqual(['1', null, '1'])
  })
  it('marks damaged and newer-format saves and preserves their raw data', () => {
    const storage = memoryStorage(), slots = new SaveSlots(storage)
    const future = JSON.stringify({ ...newState(), schema: SCHEMA + 1 })
    storage.setItem(saveSlotKey(2), '{broken')
    storage.setItem(saveSlotKey(3), future)
    expect(slots.list().map(s => s.damaged)).toEqual([false, true, true])
    expect(slots.read(2)).toBe('{broken')
    expect(slots.read(3)).toBe(future)
  })
})

describe('slot switching and the live studio', () => {
  const storage = memoryStorage()
  let failKey: string | undefined
  let runtime: typeof import('../src/ui/runtime')
  let studio: typeof import('../src/ui/studio/studioStore')
  let ui: typeof import('../src/ui/store')
  const canvas = () => studio.useStudio.getState()
  const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: 0 }).doc
  const reload = vi.fn()
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  beforeAll(async () => {
    vi.stubGlobal('localStorage', { ...storage, setItem: (k: string, v: string) => { if (k === failKey) throw new Error('quota'); storage.setItem(k, v) } })
    vi.stubGlobal('window', { clearInterval: vi.fn(), removeEventListener: vi.fn(), location: { reload } })
    runtime = await import('../src/ui/runtime')
    studio = await import('../src/ui/studio/studioStore')
    ui = await import('../src/ui/store')
  })
  beforeEach(() => {
    failKey = undefined
    runtime.switchSaveSlot(1)
    storage.values.clear()
    runtime.replaceGame(new Game())
    reload.mockClear()
  })
  afterAll(() => { vi.unstubAllGlobals(); errors.mockRestore() })

  it('opens a newly written normal slot immediately and prepares a returning slot', async () => {
    expect(await runtime.switchSaveSlotPersisted(2, 'normal')).toEqual({ ok: true })
    expect(deserialize(storage.getItem(saveSlotKey(2))!).flags.started).toBe(1)
    expect(runtime.needsPreparedGame()).toBe(false)
    expect(await runtime.switchSaveSlotPersisted(1)).toEqual({ ok: true })
    expect(runtime.needsPreparedGame()).toBe(true)
  })

  it('saves the current live drag and restores each slot’s own draft, progress and history', () => {
    canvas().commit(triangle())
    canvas().set({ name: '一号草稿' })
    canvas().snapshot()
    canvas().live(addShape(canvas().doc, 'circle', { cx: 0, cy: 0, r: 0.4 }).doc)
    runtime.game.state.res.mana = new Decimal(123)
    runtime.game.state.guide.done = ['one']
    runtime.game.saveLeyPreset('一号阵位')
    guideFact('undo')
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: true })
    expect(deserialize(storage.getItem(saveSlotKey(1))!).studioDraft?.doc.shapes).toHaveLength(2)
    expect(canvas().doc.shapes).toHaveLength(0)
    expect(canvas().undo).toEqual([])
    expect(runtime.game.state.res.mana.eq(0)).toBe(true)
    expect(runtime.game.state.guide.done).toEqual([])
    expect(runtime.game.state.leyPresets).toEqual([])
    expect(hasGuideFact('undo')).toBe(false)
    expect(ui.useUI.getState()).toMatchObject({ view: 'title', modal: null, studioDesign: undefined })
    canvas().commit(triangle())
    canvas().set({ name: '二号草稿' })
    runtime.game.state.res.mana = new Decimal(456)
    expect(runtime.switchSaveSlot(3)).toEqual({ ok: true })
    canvas().set({ name: '三号草稿' })
    canvas().commit(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.5 }).doc)
    expect(runtime.switchSaveSlot(1)).toEqual({ ok: true })
    expect(canvas().name).toBe('一号草稿')
    expect(canvas().doc.shapes).toHaveLength(2)
    expect(canvas().undo).toEqual([])
    expect(runtime.game.state.res.mana.toNumber()).toBe(123)
    expect(runtime.game.state.guide.done).toEqual(['one'])
    expect(runtime.game.state.leyPresets[0].name).toBe('一号阵位')
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: true })
    expect(canvas().name).toBe('二号草稿')
    expect(runtime.game.state.res.mana.toNumber()).toBe(456)
    expect(runtime.switchSaveSlot(3)).toEqual({ ok: true })
    expect(canvas().name).toBe('三号草稿')
    expect(canvas().doc.shapes[0].prim).toBe('circle')
  })
  it('autosaves and imports only the active slot, retaining the other two bytes for byte', () => {
    runtime.switchSaveSlot(2); runtime.switchSaveSlot(3)
    const raw1 = storage.getItem(saveSlotKey(1)), raw2 = storage.getItem(saveSlotKey(2))
    runtime.game.state.res.mana = new Decimal(777); runtime.saveNow()
    const imported = new Game(); imported.state.res.mana = new Decimal(999)
    expect(runtime.replaceGame(new Game(importSave(exportSave(imported.state))))).toBe(true)
    expect(deserialize(storage.getItem(saveSlotKey(3))!).res.mana.toNumber()).toBe(999)
    expect(storage.getItem(saveSlotKey(1))).toBe(raw1)
    expect(storage.getItem(saveSlotKey(2))).toBe(raw2)
  })
  it('rejects a damaged target before saving or changing the source', () => {
    const old = runtime.game, raw = storage.getItem(saveSlotKey(1))
    storage.setItem(saveSlotKey(2), '{broken')
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: false, reason: 'unreadable' })
    expect(runtime.game).toBe(old)
    expect(runtime.activeSaveSlot()).toBe(1)
    expect(storage.getItem(saveSlotKey(1))).toBe(raw)
    expect(storage.getItem(saveSlotKey(2))).toBe('{broken')
  })
  it('aborts switching when saving the source or creating the target is blocked', () => {
    const old = runtime.game, seen = old.state.lastSeen
    failKey = saveSlotKey(1)
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: false, reason: 'storage' })
    expect(runtime.game).toBe(old)
    expect(old.state.lastSeen).toBe(seen)
    expect(storage.getItem(saveSlotKey(2))).toBeNull()
    failKey = saveSlotKey(2)
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: false, reason: 'storage' })
    expect(runtime.activeSaveSlot()).toBe(1)
    expect(runtime.game).toBe(old)
  })
  it('keeps the current slot and game when the selection write or import write is blocked', () => {
    const old = runtime.game
    failKey = 'sigilwright.save.active.v1'
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: false, reason: 'storage' })
    expect(runtime.activeSaveSlot()).toBe(1)
    expect(runtime.game).toBe(old)
    failKey = saveSlotKey(1)
    const raw = storage.getItem(saveSlotKey(1))
    expect(runtime.replaceGame(new Game())).toBe(false)
    expect(runtime.game).toBe(old)
    expect(storage.getItem(saveSlotKey(1))).toBe(raw)
  })
  it('applies offline time only to the loaded slot and does not count it twice', () => {
    const target = new Game(), expected = new Game()
    for (const g of [target, expected]) {
      const id = g.createDesign('离线阵', triangle())
      const node = g.addNode('sigil', 0, 0, id)!
      g.connect(node, 'fire', 'n1', 'in')
      expect(g.rate('mana').gt(0)).toBe(true)
      g.state.lastSeen = Date.now() - 120_000
    }
    const simulation = vi.spyOn(Game.prototype, 'simulate')
    storage.setItem(saveSlotKey(2), serialize(target.state))
    const sourceTime = runtime.game.state.life.playTime
    expect(runtime.switchSaveSlot(2)).toEqual({ ok: true })
    expect(simulation).toHaveBeenCalledTimes(1)
    const elapsed = simulation.mock.calls[0][0]
    expect(elapsed).toBeGreaterThanOrEqual(120)
    expected.simulate(elapsed)
    expect(runtime.game.state.res.mana.eq(expected.state.res.mana)).toBe(true)
    expect(deserialize(storage.getItem(saveSlotKey(1))!).life.playTime).toBe(sourceTime)
    const mana = runtime.game.state.res.mana
    simulation.mockClear()
    runtime.switchSaveSlot(1); runtime.switchSaveSlot(2)
    expect(simulation).not.toHaveBeenCalled()
    expect(runtime.game.state.res.mana.eq(mana)).toBe(true)
    simulation.mockRestore()
  })
  it('deletes an inactive slot and its guide UI without changing the live game', () => {
    runtime.switchSaveSlot(2); runtime.switchSaveSlot(3)
    const old = runtime.game, raw1 = storage.getItem(saveSlotKey(1)), raw3 = storage.getItem(saveSlotKey(3))
    storage.setItem(guideSlotKey(2), '1')
    expect(runtime.deleteSaveSlot(2)).toBe(true)
    expect(runtime.game).toBe(old)
    expect(runtime.activeSaveSlot()).toBe(3)
    expect(storage.getItem(saveSlotKey(2))).toBeNull()
    expect(storage.getItem(guideSlotKey(2))).toBeNull()
    expect(storage.getItem(saveSlotKey(1))).toBe(raw1)
    expect(storage.getItem(saveSlotKey(3))).toBe(raw3)
  })
  it('deletes the active slot and reloads, retaining the other two and shared audio settings', () => {
    runtime.switchSaveSlot(2); runtime.switchSaveSlot(3)
    const raw1 = storage.getItem(saveSlotKey(1)), raw2 = storage.getItem(saveSlotKey(2))
    storage.setItem('sigilwright.settings.v1', JSON.stringify({ music: 0.2, sfx: 0.3, uiScale: 1.1 }))
    expect(runtime.deleteSaveSlot(3)).toBe(true)
    expect(storage.getItem(saveSlotKey(3))).toBeNull()
    expect(storage.getItem(saveSlotKey(1))).toBe(raw1)
    expect(storage.getItem(saveSlotKey(2))).toBe(raw2)
    expect(JSON.parse(storage.getItem('sigilwright.settings.v1')!)).toMatchObject({ music: 0.2, sfx: 0.3, uiScale: 1.1 })
    expect(reload).toHaveBeenCalledOnce()
    expect(runtime.saveNow()).toBe(false)
  })
})
