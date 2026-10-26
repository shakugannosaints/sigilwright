import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize, restoreSaveSnapshot } from '../src/core/save/save'
import { executeTestCode } from '../src/content/testing/cheats'
import { newSpeedrun } from '../src/core/economy/speedrun'
import { prepareTestCode, type TestCodeReply, type TestCodeRequest } from '../src/ui/studio/testCode'
import { computeTestCode } from '../src/ui/studio/testCode.worker'
import { runCommands } from '../src/core/commands/parse'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'

class FakeWorker {
  static all: FakeWorker[] = []
  onmessage?: (event: { data: TestCodeReply }) => void
  onerror?: () => void
  onmessageerror?: () => void
  request!: TestCodeRequest
  stopped = false
  constructor() { FakeWorker.all.push(this) }
  postMessage(request: TestCodeRequest) { this.request = request }
  terminate() { this.stopped = true }
  complete(reply = computeTestCode(this.request)) { this.onmessage?.({ data: structuredClone(reply) }) }
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
function fake() { FakeWorker.all = []; vi.stubGlobal('Worker', FakeWorker) }

it('prepares fifty-minute production with the same native settlement and installs it once', async () => {
  fake(); vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
  const g = new Game(), id = g.createDesign('fire', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  g.connect(g.addNode('sigil', 0, 0, id)!, 'fire', 'n1', 'in')
  const before = serialize(g.state), expected = new Game(restoreSaveSnapshot(before))
  executeTestCode(expected, 'fkxqsvivo50')
  const pending = prepareTestCode(g, undefined, () => true, 'fkxqsvivo50')
  expect(serialize(g.state)).toBe(before)
  expect(FakeWorker.all[0].request.code).toBe('fkxqsvivo50')
  FakeWorker.all[0].complete()
  expect(await pending).toBe(true)
  expect(serialize(g.state)).toBe(serialize(expected.state))
  expect(g.state.life.playTime).toBe(3000)
  FakeWorker.all[0].complete()
  expect(serialize(g.state)).toBe(serialize(expected.state))
})

it('cancels time advancement and ignores a late completed result', async () => {
  fake()
  const g = new Game(), before = serialize(g.state), abort = new AbortController()
  const pending = prepareTestCode(g, abort.signal, () => true, 'fkxqsvivo50').catch(error => error.name)
  abort.abort()
  expect(await pending).toBe('AbortError')
  FakeWorker.all[0].complete()
  expect(serialize(g.state)).toBe(before)
  expect(FakeWorker.all[0].stopped).toBe(true)
})

it('retains an autosave checkpoint without discarding a completed time advance', async () => {
  fake()
  const g = new Game(), pending = prepareTestCode(g, undefined, () => true, 'fkxqsvivo50')
  const checkpoint = g.state.lastSeen + 1234
  g.state.lastSeen = checkpoint
  FakeWorker.all[0].complete()
  expect(await pending).toBe(true)
  expect(g.state.life.playTime).toBe(3000)
  expect(g.state.lastSeen).toBe(checkpoint)
})

it('advances the exact live state while preserving gifted star history and historical paid rights', async () => {
  fake()
  const g = new Game()
  g.state.stars = ['s.dawn']; g.state.starHistory = []
  g.state.upgrades['a.depth'] = 2; g.state.upgrades['rw.depth'] = 1
  g.invalidate()
  const expected = Game.fromPreparedSave(restoreSaveSnapshot(serialize(g.state)))
  executeTestCode(expected, 'fkxqsvivo50')
  const pending = prepareTestCode(g, undefined, () => true, 'fkxqsvivo50')
  FakeWorker.all[0].complete()
  expect(await pending).toBe(true)
  expect(serialize(g.state)).toBe(serialize(expected.state))
  expect(g.state.starHistory).toEqual([])
  expect(g.state.upgrades['a.depth']).toBe(2)
  expect(g.state.upgrades['rw.depth']).toBe(1)
})

it.each([false, true])('installs the same complete unlock as the original API only after worker success, speedrun=%s', speedrun => {
  return (async () => {
    fake(); vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
    const actual = new Game(), expected = new Game()
    if (speedrun) { actual.state.speedrun = newSpeedrun(); expected.state.speedrun = newSpeedrun() }
    const before = serialize(actual.state), prepared = prepareTestCode(actual)
    expect(serialize(actual.state)).toBe(before)
    executeTestCode(expected, 'whosyourdaddy')
    FakeWorker.all[0].complete()
    expect(await prepared).toBe(true)
    expect(JSON.parse(serialize(actual.state))).toEqual(JSON.parse(serialize(expected.state)))
    expect(FakeWorker.all[0].stopped).toBe(true)
    expect(actual.state.blueprint.nodes.filter(n => n.type === 'sigil').every(n => !!actual.peekProductionShape(n.design!))).toBe(true)
    const repeated = prepareTestCode(actual)
    executeTestCode(expected, 'whosyourdaddy'); FakeWorker.all[1].complete()
    expect(await repeated).toBe(true)
    expect(JSON.parse(serialize(actual.state))).toEqual(JSON.parse(serialize(expected.state)))
  })()
}, 30000)

it('leaves live input untouched on cancellation, bad replies and failure, with no synchronous retry', async () => {
  fake()
  const g = new Game(), before = serialize(g.state), abort = new AbortController()
  const cancelled = prepareTestCode(g, abort.signal).catch(error => error.name)
  abort.abort(); expect(await cancelled).toBe('AbortError')
  expect(FakeWorker.all[0].stopped).toBe(true)
  const failed = prepareTestCode(g).catch(error => error.message)
  FakeWorker.all[1].onerror?.(); expect(await failed).toContain('failed')
  const bad = prepareTestCode(g).catch(error => error.message)
  FakeWorker.all[2].complete({ raw: 'invalid' }); expect(await bad).toBeTruthy()
  expect(serialize(g.state)).toBe(before)
})
it.each([null, undefined, 42, 'invalid', {}, { raw: 42 }])('rejects malformed Worker envelopes without throwing from the message handler: %j', async reply => {
  fake()
  const g = new Game(), before = serialize(g.state), abort = new AbortController()
  const pending = prepareTestCode(g, abort.signal).catch(error => error.message)
  try {
    expect(() => FakeWorker.all[0].onmessage?.({ data: reply as unknown as TestCodeReply })).not.toThrow()
    expect(await pending).toContain('Invalid test preparation')
    expect(FakeWorker.all[0].stopped).toBe(true)
    expect(serialize(g.state)).toBe(before)
  } finally { abort.abort() }
})
it('restores the exact current snapshot without normalizing gifted star history or running save migrations', () => {
  const g = new Game(); g.state.stars = ['s.dawn']; g.state.starHistory = []
  const raw = serialize(g.state), restored = restoreSaveSnapshot(raw)
  expect(serialize(restored)).toBe(raw)
  restored.res.mana = restored.res.mana.add(13)
  expect(g.state.res.mana.toString()).toBe('0')
  expect(() => restoreSaveSnapshot(raw.replace('"schema":18', '"schema":17'))).toThrow('version')
})
it('rejects real edits and switched saves, including mutations without invalidate', async () => {
  fake()
  const g = new Game(), first = prepareTestCode(g)
  g.state.flags.editedDuringPreparation = 1
  FakeWorker.all[0].complete({ raw: FakeWorker.all[0].request.raw })
  expect(await first).toBe(false); expect(g.state.flags.editedDuringPreparation).toBe(1)
  const second = prepareTestCode(g, undefined, () => false)
  FakeWorker.all[1].complete({ raw: FakeWorker.all[1].request.raw }); expect(await second).toBe(false)
})
it('awaits asynchronous console operations and does not run following statements after cancellation', async () => {
  let finish!: (value: boolean) => void, cancelled = false
  const apply = vi.fn(), synchronous = vi.fn(() => false)
  const env = () => ({ doc: emptyDoc(), selection: [], num: Number, unlocked: () => true, runTestCode: synchronous,
    runTestCodeAsync: () => new Promise<boolean>(resolve => { finish = resolve }) })
  const pending = runCommands('whosyourdaddy\nclear', env, apply, undefined, { cancelled: () => cancelled })
  expect(apply).not.toHaveBeenCalled(); expect(synchronous).not.toHaveBeenCalled()
  cancelled = true; finish(true)
  const result = await pending
  expect(result.completed).toBe(1); expect(result.remaining).toBe('clear'); expect(apply).toHaveBeenCalledOnce()
})
