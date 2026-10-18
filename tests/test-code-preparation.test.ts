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
