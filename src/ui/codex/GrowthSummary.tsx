import { useEffect, useRef } from 'react'
import { game, onGameReplaced } from '../runtime'
import { useTicker } from '../store'
import { fmtMul } from '../../core/math/format'

/** Quiet rolling investment summary; lower-layer rebuilding creates no toast stream. */
export function GrowthSummary() {
  useTicker(4)
  const data = useRef({ at: game.state.life.playTime, levels: 0, research: 0, rate: game.rate('mana') })
  useEffect(() => {
    let offs: (() => void)[] = []
    const bind = () => {
      offs.forEach(f => f())
      const upgrades = { ...game.state.upgrades }
      data.current = { at: game.state.life.playTime, levels: 0, research: 0, rate: game.rate('mana') }
      const rotate = () => {
        if (game.state.life.playTime - data.current.at >= 300) data.current = { at: game.state.life.playTime, levels: 0, research: 0, rate: game.rate('mana') }
      }
      offs = [game.bus.on('upgrade:bought', ({ id, level }) => {
        rotate(); data.current.levels += Math.max(0, level - (upgrades[id] ?? 0)); upgrades[id] = level
      }), game.bus.on('research:done', () => { rotate(); data.current.research++ })]
    }
    bind(); const off = onGameReplaced(bind)
    return () => { offs.forEach(f => f()); off() }
  }, [])
  const d = data.current
  if (!d.levels && !d.research) return null
  return <div className="project-queue dim">本轮成长摘要 · 投资 {d.levels} 级 · 研究 {d.research} 级
    {d.rate.gt(0) && <span> · 法力速度 {fmtMul(game.rate('mana').div(d.rate))}</span>}
  </div>
}
