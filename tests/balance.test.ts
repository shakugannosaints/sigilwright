import { writeFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import { describe, expect, it, vi } from 'vitest'
import { Game } from '../src/core/economy/game'
import { runSim } from '../tools/simulator/sim'
import { STRATEGIES } from '../tools/simulator/strategy'
import { EXPERT_BUILDERS } from '../tools/simulator/expert-policy'
import { GROWTH_BUILDERS, budgetGrowthSearch } from '../tools/simulator/growth-designs'
import { growthPolicy } from '../tools/simulator/growth-search'
import { subSearch } from '../tools/simulator/sub-search'

const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

describe('pacing simulator', () => {
  it('the first reforge funds earned growth and the next cycle improves actual production', () => {
    const budget = budgetGrowthSearch(), nested = subSearch({ clones: false, feedback: true })
    let before = new Decimal(0), gain = new Decimal(0), recovered = new Decimal(0), firstCycle = false
    const reforge = Game.prototype.reforge
    const spy = vi.spyOn(Game.prototype, 'reforge').mockImplementation(function(this: Game) {
      if (!this.state.life.reforges) { before = this.rate('mana'); gain = this.reforgeGain() }
      const ok = reforge.call(this)
      if (ok && this.state.life.reforges === 1) firstCycle = true
      else if (ok) firstCycle = false
      return ok
    })
    let r: ReturnType<typeof runSim>
    try { r = runSim({ maxHours: 2, expert: true, strategy: STRATEGIES.skilled, builders: [...EXPERT_BUILDERS, ...GROWTH_BUILDERS],
      onConfigure: growthPolicy(STRATEGIES.skilled), search: g => [...budget(g), ...nested(g)],
      onDecide: g => { if (firstCycle) recovered = recovered.max(g.rate('mana')) },
      stopAtWard: 2, decideEvery: 30 })
    } finally { spy.mockRestore() }
    const lines = r.events.map(e => `| ${mm(e.t)} | ${e.what} |`)
    if (process.env.SIM_PRINT) console.log(lines.join('\n'))
    if (process.env.SIM_WRITE) {
      writeFileSync('docs/BALANCE.md', [
        '# 数值校准记录', '',
        '由 `SIM_WRITE=1 pnpm vitest run tests/balance.test.ts` 生成。真实 Game 与有限合法构筑验证首次重铸后的投资反馈；原 20～40 分钟仅作时长参考，不能证明全局最优或完整六章节奏。完整审计见 docs/reviews/2026-10-04/economy-v3/README.md。', '',
        `首次重铸：**${mm(r.firstReforge)}**；模拟结束累计星尘 ${r.stardust.toString()}，游戏时间 ${mm(r.game.state.life.playTime)}。`, '',
        '| 时间 | 事件 |', '|---|---|', ...lines, '',
      ].join('\n'))
    }
    expect(r.firstReforge).toBeGreaterThan(0)
    expect(gain.gt(0)).toBe(true)
    expect(r.game.state.starHistory.length).toBeGreaterThan(0)
    expect(recovered.gt(before), `before=${before}; first-cycle peak=${recovered}`).toBe(true)
    expect(r.game.state.ward).toBe(2)
  }, 120_000)
})
