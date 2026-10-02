import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { runSim } from '../tools/simulator/sim'
import { STRATEGIES } from '../tools/simulator/strategy'
import { EXPERT_BUILDERS, expertPolicy } from '../tools/simulator/expert-policy'

const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

describe('pacing simulator', () => {
  it('first reforge lands in the intended window', () => {
    const r = runSim({ maxHours: 4, expert: true, strategy: STRATEGIES.skilled, builders: EXPERT_BUILDERS,
      onDecide: expertPolicy({ allocate: true }), decideEvery: 30 })
    const lines = r.events.map(e => `| ${mm(e.t)} | ${e.what} |`)
    if (process.env.SIM_PRINT) console.log(lines.join('\n'))
    if (process.env.SIM_WRITE) {
      writeFileSync('docs/BALANCE.md', [
        '# 数值校准记录', '',
        '由 `SIM_WRITE=1 pnpm vitest run tests/balance.test.ts` 生成。真实 Game、有限参考设计和贪心购买仅验证早期重铸窗口，不能证明全局最优，也不构成六章 200 小时验收。完整审计见 docs/reviews/2026-10-02/progression-rebalance-results.md。', '',
        `首次重铸：**${mm(r.firstReforge)}**；模拟结束累计星尘 ${r.stardust.toString()}，游戏时间 ${mm(r.game.state.life.playTime)}。`, '',
        '| 时间 | 事件 |', '|---|---|', ...lines, '',
      ].join('\n'))
    }
    expect(r.firstReforge).toBeGreaterThanOrEqual(20 * 60)
    expect(r.firstReforge).toBeLessThanOrEqual(40 * 60)
  }, 120_000)
})
