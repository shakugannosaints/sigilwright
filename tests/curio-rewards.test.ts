import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { BAL } from '../src/content/economy/balance'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { curioGrantText, curioRewardText } from '../src/ui/curio'

afterEach(() => vi.restoreAllMocks())

function addManaProduction(g: Game): void {
  const id = g.createDesign('production', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .9, rot: Math.PI / 2 }).doc)
  const source = g.addNode('sigil', 0, 0, id)!, sink = g.addNode('condenser', 200, 0)!
  expect(g.connect(source, 'fire', sink, 'in')).toBeTruthy()
  expect(g.rate('mana').gt(0)).toBe(true)
}

describe('available instant rewards and dormant permanent rights', () => {
  it.each([
    ['web', ['r.hex', 'r.segment'], 'u.ink2', 2],
    ['eightfold', ['r.star', 'r.square'], 'u.ampT', 1],
  ] as const)('keeps the %s floor through reloads without replaying its locked instant level', (key, tools, up, laterWard) => {
    const g = new Game(newState()), n = R.named.must(`named.c.${key}`), event = vi.fn()
    g.state.research.push(...tools); g.invalidate()
    g.bus.on('named:found', event)
    for (let pass = 0; pass < 3; pass++) noticeAndCollect(g, g.analyzeDoc(n.sample!()))
    const floor = n.minor!.reward.floor!
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(g.state.upgrades[up] ?? 0).toBe(0)
    expect(g.curioFloors()[up]).toBe(floor.lv)
    const receipt = event.mock.calls.find(([e]) => e.id === n.id)![0].reward
    expect(receipt.floor).toEqual({ up, lv: floor.lv, levels: 0, skipped: 'locked' })
    expect(curioGrantText(receipt)).toContain('解锁时和每次重置后至少为')
    expect(curioGrantText(receipt)).toContain('不会补发')

    const loaded = new Game(deserialize(serialize(g.state))), reward = vi.spyOn(loaded, 'grantCurio')
    loaded.state.ward = laterWard
    if (key === 'eightfold') loaded.state.research.push('r.amplifier')
    loaded.invalidate(); loaded.applyCurioFloors()
    expect(loaded.state.upgrades[up]).toBe(floor.lv)
    loaded.state.upgrades[up] = 5
    noticeAndCollect(loaded, loaded.analyzeDoc(n.sample!())); loaded.applyCurioFloors()
    expect(loaded.state.upgrades[up]).toBe(5)
    expect(reward).not.toHaveBeenCalled()
    loaded.state.run.manaTotal = new Decimal('1e20'); loaded.invalidate()
    expect(loaded.canReforge()).toBe(true)
    loaded.reforge()
    expect(loaded.state.upgrades[up]).toBe(floor.lv)
  })

  it('keeps permanent capacity rights when the immediate level is already capped', () => {
    const g = new Game(newState()), max = R.upgrades.must('u.capacity').max!
    g.state.named['named.c.rings'] = 1
    g.state.upgrades['u.capacity'] = max; g.invalidate()
    const receipt = g.grantCurio(BAL.curio.rings)
    expect(receipt.floor).toEqual({ up: 'u.capacity', lv: 1, levels: 0, skipped: 'maxed' })
    expect(g.state.upgrades['u.capacity']).toBe(max)
    expect(g.curioFloors()['u.capacity']).toBe(1)
    expect(curioGrantText(receipt)).toContain('已达等级上限')
  })

  it('reports the actual level increase when the permanent floor supplies more than the instant level', () => {
    const g = new Game(newState())
    g.state.flags.altar = 1; g.invalidate()
    const receipt = g.grantCurio(BAL.curio.trio)
    expect(receipt.floor!.levels).toBe(2)
    expect(curioGrantText(receipt)).toContain('已提升 2 级')
    expect(curioGrantText(receipt)).not.toContain('本次未发放')
  })

  it('preserves starting mana without paying it into the current wallet', () => {
    const g = new Game(newState()), n = R.named.must('named.c.moon'), before = g.state.res.mana
    noticeAndCollect(g, g.analyzeDoc(n.sample!()))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(g.state.res.mana.eq(before)).toBe(true)
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.stats.get('start.mana')).toBe(g.stats.get('start.mana'))
    expect(loaded.stats.get('start.mana')).toBeGreaterThanOrEqual(BAL.curio.moon.startMana)
    loaded.state.run.manaTotal = new Decimal('1e20'); loaded.invalidate(); loaded.reforge()
    expect(loaded.state.res.mana.eq(loaded.stats.get('start.mana'))).toBe(true)
  })

  it.each(['insight', 'aether'])('skips a locked %s burst even if a prebuilt economy exposes a positive rate', res => {
    const g = new Game(newState()), before = g.state.res[res]
    const rate = vi.spyOn(g, 'rate').mockReturnValue(new Decimal(5))
    const receipt = g.grantCurio({ burst: { res, min: 10 } })
    expect(rate).not.toHaveBeenCalled()
    expect(receipt.burst).toEqual({ res, amount: '0', skipped: 'locked' })
    expect(g.state.res[res].eq(before)).toBe(true)
    expect(curioGrantText(receipt)).toContain('尚未解锁')
  })

  it('skips a zero-production burst permanently even when its tools are ready', () => {
    const g = new Game(newState()), n = R.named.must('named.c.eight'), event = vi.fn()
    g.state.research.push('r.square'); g.invalidate()
    g.bus.on('named:found', event)
    noticeAndCollect(g, g.analyzeDoc(n.sample!()))
    const receipt = event.mock.calls.find(([e]) => e.id === n.id)![0].reward
    expect(receipt.burst).toEqual({ res: 'mana', amount: '0', skipped: 'zero' })
    expect(curioGrantText(receipt)).toContain('当前没有魔力产出')
    const loaded = new Game(deserialize(serialize(g.state))), reward = vi.spyOn(loaded, 'grantCurio')
    addManaProduction(loaded)
    const mana = loaded.state.res.mana
    noticeAndCollect(loaded, loaded.analyzeDoc(n.sample!()))
    expect(reward).not.toHaveBeenCalled()
    expect(loaded.state.res.mana.eq(mana)).toBe(true)
  })

  it.each(['mana', 'insight', 'aether'])('pays and reports exactly the available %s production', res => {
    const g = new Game(newState())
    g.state.flags.altar = 1; g.state.ward = 3; g.state.research.push('r.pent'); g.invalidate()
    // Isolate currency admission and payout; production networks have their own tests.
    vi.spyOn(g, 'rate').mockReturnValue(new Decimal(7))
    const before = g.state.res[res], receipt = g.grantCurio({ burst: { res, min: 5 } })
    expect(receipt.burst).toEqual({ res, amount: '2100' })
    expect(g.state.res[res].sub(before).eq(2100)).toBe(true)
    expect(curioGrantText(receipt)).toContain('已获得')
    expect(curioGrantText(receipt)).not.toContain('补发')
  })

  it('uses the current discovery bonuses even when production was cached before it', () => {
    const g = new Game(newState())
    addManaProduction(g)
    const rate = g.rate('mana')
    g.state.named['named.flower'] = 1
    const before = g.state.res.mana, receipt = g.grantCurio(BAL.curio.eight)
    const amount = rate.mul(1.5).mul(BAL.curio.eight.burst.min * 60)
    expect(new Decimal(receipt.burst!.amount).eq(amount)).toBe(true)
    expect(g.state.res.mana.sub(before).eq(amount)).toBe(true)
  })

  it('skips an ascend cut when its normal star gate is absent', () => {
    const g = new Game(newState())
    g.state.ward = 4; g.state.run.manaTotal = new Decimal('1e100'); g.invalidate()
    expect(g.ascendGain().eq(0)).toBe(true)
    expect(g.canAscend()).toBe(false)
    const before = serialize(g.state), receipt = g.grantCurio(BAL.curio.hexcusp)
    expect(receipt.cut).toEqual({ layer: 'ascend', amount: '0', skipped: 'locked' })
    expect(serialize(g.state)).toBe(before)
  })

  it('does not settle any lower ledger for a unity cut without the normal curve requirement', () => {
    const g = new Game(newState())
    g.state.ward = 4; g.state.stars.push('s2.gate'); g.state.run.manaTotal = new Decimal('1e100'); g.invalidate()
    expect(g.unityGain().gt(0)).toBe(true)
    expect(g.canUnify()).toBe(false)
    const before = serialize(g.state), receipt = g.grantCurio(BAL.curio.mandala)
    expect(receipt.cut).toEqual({ layer: 'unity', amount: '0', skipped: 'locked' })
    expect(serialize(g.state)).toBe(before)
    expect(curioGrantText(receipt)).toContain('归一尚不可用')
  })

  it('does not touch ledgers when an available cut rounds down to zero', () => {
    const g = new Game(newState())
    g.state.run.manaTotal = new Decimal(R.prestige.must('reforge').thresholdForState!(g.state)); g.invalidate()
    // A prior valid advance leaves exactly one star dust of payable rights.
    g.grantCurio({ cut: { layer: 'reforge', frac: .999 } })
    expect(g.canReforge()).toBe(true)
    expect(g.reforgeGain().eq(1)).toBe(true)
    const before = serialize(g.state), receipt = g.grantCurio(BAL.curio.lotus)
    expect(receipt.cut).toEqual({ layer: 'reforge', amount: '0', skipped: 'zero' })
    expect(serialize(g.state)).toBe(before)
    expect(curioGrantText(receipt)).toContain('预支取整后为零')
  })

  it.each(['reforge', 'ascend', 'unity'] as const)('pays an available %s cut without resetting and reports its real amount', layer => {
    const g = new Game(newState())
    g.state.ward = 4; g.state.research.push('r.arc'); g.state.stars.push('s2.gate')
    g.state.run.manaTotal = new Decimal('1e100')
    // Settlement fixture: the real curve scorer is covered separately.
    vi.spyOn(g, 'bestCurveP').mockReturnValue(2); g.invalidate()
    expect(layer === 'reforge' ? g.canReforge() : layer === 'ascend' ? g.canAscend() : g.canUnify()).toBe(true)
    const gain = layer === 'reforge' ? g.reforgeGain() : layer === 'ascend' ? g.ascendGain() : g.unityGain()
    const currency = R.prestige.must(layer).currency, before = g.state.res[currency], amount = gain.mul(.1).floor()
    expect(amount.gt(0)).toBe(true)
    const receipt = g.grantCurio({ cut: { layer, frac: .1 } })
    expect(receipt.cut).toEqual({ layer, amount: amount.toString() })
    expect(g.state.res[currency].sub(before).eq(amount)).toBe(true)
    expect(g.state.life.reforges + g.state.life.ascensions + g.state.life.unities).toBe(0)
    expect(curioGrantText(receipt)).toContain('已获得')
  })

  it('describes catalogue rewards conditionally and formats receipts without unresolved placeholders', () => {
    for (const reward of Object.values(BAL.curio)) {
      const text = curioRewardText(reward)
      expect(text).not.toMatch(/\{\w+\}/)
      if ('burst' in reward || 'cut' in reward) {
        expect(text).toContain('burst' in reward ? '未满足条件时不补发' : '否则不发放')
        expect(text).toContain('首次收录时')
      }
      expect(curioGrantText(new Game(newState()).grantCurio(reward))).not.toMatch(/\{\w+\}/)
    }
  })
})

/** Preserve these reward/admission fixtures with an explicit player collection step. */
function noticeAndCollect(g: Game, analysis: ReturnType<Game['analyzeDoc']>): void {
  g.notice(analysis)
  for (const entry of R.named.all()) if (g.canCollectNamed(entry.id)) g.collectNamed(entry.id)
}
