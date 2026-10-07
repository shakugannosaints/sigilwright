import { t, useLocale } from '../../i18n'
import { useEffect, useRef } from 'react'
import { game, onGameReplaced } from '../runtime'
import { useTicker } from '../store'
import { fmtMul } from '../../core/math/format'
import { RecentGrowth } from './recentGrowth'

/** Quiet rolling investment summary; lower-layer rebuilding creates no toast stream. */
export function GrowthSummary() {
  useLocale()
  useTicker(4)
  const data = useRef<RecentGrowth | null>(null)
  useEffect(() => {
    let offs: (() => void)[] = []
    const bind = () => {
      offs.forEach(f => f())
      const research = () => Object.fromEntries(game.state.research.map(id => [id, game.researchLevel(id)]))
      const learned = () => Object.fromEntries(Object.entries(game.state.flags).filter(([id]) => id.startsWith('rebuild.')).map(([id, level]) => [id.slice(8), level]))
      data.current = new RecentGrowth(game.state.upgrades, research(), learned())
      const observe = () => data.current!.observe(game.state.life.playTime, game.state.upgrades, research(), learned())
      offs = [game.bus.on('upgrade:bought', observe), game.bus.on('research:done', observe)]
    }
    bind(); const off = onGameReplaced(bind)
    return () => { offs.forEach(f => f()); off() }
  }, [])
  const d = data.current?.totals(game.state.life.playTime)
  if (!d || !d.levels && !d.research) return null
  return <div className="project-queue dim">{t('ui.text.0d804453db')}{d.levels}{t('ui.text.dcf609a940')}{d.research}{t('ui.text.27e4026a54')}<span>{t('ui.text.58decee351')}{fmtMul(game.stats.getD('output.mul'))}</span>
  </div>
}
