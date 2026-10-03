import { useState } from 'react'
import { R } from '../../core/registry'
import { goalStatus } from '../../core/economy/goals'
import { projectProgress } from '../../content/economy/projects'
import { fmt, fmtDuration } from '../../core/math/format'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker } from '../store'

export function GoalQueue() {
  useGameChange(); useTicker(4)
  if (!game.hasGrant('automation.queue')) return null
  const queue = game.state.automation.queue
  const move = (i: number) => {
    const copy = [...queue]; [copy[i - 1], copy[i]] = [copy[i], copy[i - 1]]; game.setAutomation({ queue: copy })
  }
  return <details className="project-queue"><summary>目标队列 · {queue.length} 项</summary>
    {queue.length === 0 && <p className="dim">选择研究或阶段工程加入队列，使魔按顺序完成投资。</p>}
    {queue.map((goal, i) => {
      const status = goalStatus(game, goal)
      const name = goal.kind === 'research' ? t(R.research.get(goal.id)?.nameKey ?? goal.id)
        : goal.kind === 'upgrade' ? t(R.upgrades.get(goal.id)?.nameKey ?? goal.id) : game.state.designs[goal.id]?.name ?? goal.id
      return <div className="project-queue-row" key={`${goal.kind}-${goal.id}-${i}`}>
        <span>{name}</span><span className="dim mono">{status.complete ? '已完成' : !status.ready ? '待前置完成'
          : status.missing.length ? `待供给：${status.missing.map(id => t(R.resources.must(id).nameKey)).join('、')}`
          : Number.isFinite(status.seconds) ? fmtDuration(status.seconds * 1000) : '待配置供给'}</span>
        {i > 0 && <button className="btn small" aria-label={`上移 ${name}`} onClick={() => move(i)}>↑</button>}
        <button className="btn small" aria-label={`移除 ${name}`} onClick={() => game.setAutomation({ queue: queue.filter((_, j) => j !== i) })}>×</button>
      </div>
    })}
  </details>
}

export function Projects({ onPick }: { onPick: (id: string) => void }) {
  useTicker(4); useGameChange()
  const [selected, setSelected] = useState<number>()
  const chapter = selected ?? game.state.ward
  const rows = R.projects.all().filter(p => p.chapter === chapter)
  const done = rows.filter(p => projectProgress(game, p).complete).length
  const active = rows.find(p => !projectProgress(game, p).complete)
  return <details className="stage-projects">
    <summary>阶段工程 · {done}/{rows.length}{active && ` · ${active.title}`}</summary>
    <select aria-label="工程章节" value={chapter} onChange={e => setSelected(Number(e.target.value))}>
      {Array.from({ length: game.state.ward }, (_, i) => <option value={i + 1} key={i}>第 {i + 1} 章</option>)}
    </select>
    <div className="project-cards">
      {rows.map(p => {
        const status = projectProgress(game, p), next = p.goals.find(g => !goalStatus(game, g).complete)
        const s = next && goalStatus(game, next)
        return <article key={p.id} className={`project-card ${status.complete ? 'complete' : ''}`}>
          <div><strong>{p.title}</strong><span className="mono">{Math.round(status.fraction * 100)}%</span></div>
          <progress max={1} value={status.fraction} /><p className="dim">{p.description}</p>
          {next && <div className="project-cost">{Object.entries(s!.cost).map(([id, n]) => <span key={id}>{t(R.resources.must(id).nameKey)} {fmt(game.state.res[id])}/{fmt(n)}</span>)}</div>}
          <div className="project-actions">
            {p.goals.some(g => R.research.has(g.id)) && <button className="btn small" onClick={() => onPick(p.goals.find(g => R.research.has(g.id))!.id)}>查看研究</button>}
            {!status.complete && game.hasGrant('automation.queue') && <button className="btn small" onClick={() => p.goals.forEach(goal => { if (!goalStatus(game, goal).complete) game.enqueueGoal(goal) })}>加入队列</button>}
            {!status.complete && !next && <span className="dim">研修完成，可在图录中认可作品。</span>}
          </div>
        </article>
      })}
    </div><GoalQueue />
  </details>
}
