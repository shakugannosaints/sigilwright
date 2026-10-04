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
  const [currency,setCurrency]=useState('insight')
  if (!game.hasGrant('automation.queue')) return null
  const queue = game.state.automation.queue
  const next = game.activeGoal()
  const nextName = next && (next.kind === 'research' ? t(R.research.get(next.id)?.nameKey ?? next.id)
    : next.kind === 'upgrade' ? t(R.upgrades.get(next.id)?.nameKey ?? next.id) : next.kind === 'star' ? t(R.stars.get(next.id)?.nameKey ?? next.id) : game.state.designs[next.id]?.name ?? next.id)
  const move = (i: number) => {
    const copy = [...queue]; [copy[i - 1], copy[i]] = [copy[i], copy[i - 1]]; game.setAutomation({ queue: copy })
  }
  return <details className="project-queue"><summary>目标队列 · {queue.length} 项{nextName && ` · 下一项：${nextName}`}</summary>
    <div className="supply-controls">
      <label><input type="checkbox" checked={game.state.automation.supply} onChange={e=>game.setAutomation({supply:e.target.checked,supplyCurrency:''})} /> 供给方案自动切换</label>
      <p className="dim">按目标资金缺口切换已保存的蓝图，完整放大回路可依次供给不同资源。</p>
      <select className="field" aria-label="供给方案资源" value={currency} onChange={e=>setCurrency(e.target.value)}>
        {R.resources.all().filter(r=>!['stardust','crown','seal'].includes(r.id)).map(r=><option key={r.id} value={r.id}>{t(r.nameKey)}</option>)}
      </select>
      <button className="btn small" onClick={()=>game.saveSupplyPlan(currency,`${t(R.resources.must(currency).nameKey)}供给`)}>保存当前供给方案</button>
      {Object.entries(game.state.supplyPlans).map(([id,p])=><div className="project-queue-row" key={id}>
        <span>{p.name}</span><span className="mono dim">{fmt(game.supplyPlanValid(p)?game.supplyRates(p)[id]??0:0)}/秒</span>
        <button className="btn small" disabled={!game.supplyPlanValid(p)} onClick={()=>{game.setAutomation({supply:false});game.setBlueprint(p.blueprint);game.setLey(p.ley)}}>载入</button>
        <button className="btn small" aria-label={`移除 ${p.name}`} onClick={()=>game.removeSupplyPlan(id)}>×</button>
      </div>)}
    </div>
    {queue.length === 0 && <p className="dim">选择研究或阶段工程加入队列，使魔按顺序完成投资。</p>}
    {queue.map((goal, i) => {
      const status = goalStatus(game, goal)
      const name = goal.kind === 'research' ? t(R.research.get(goal.id)?.nameKey ?? goal.id)
        : goal.kind === 'upgrade' ? t(R.upgrades.get(goal.id)?.nameKey ?? goal.id) : goal.kind === 'star' ? t(R.stars.get(goal.id)?.nameKey ?? goal.id) : game.state.designs[goal.id]?.name ?? goal.id
      const researchMax = goal.kind === 'research' ? R.research.get(goal.id)?.levels ?? 1 : 1
      const showsLevel = goal.kind === 'upgrade' || goal.kind === 'research' && researchMax > 1
      const currentLevel = goal.kind === 'research' ? game.researchLevel(goal.id) : game.state.upgrades[goal.id] ?? 0
      const targetLevel = goal.kind === 'research' ? Math.min(goal.level ?? researchMax, researchMax) : goal.kind === 'upgrade' ? goal.level ?? 1 : 0
      const levelText = showsLevel ? ` · Lv ${currentLevel} → ${targetLevel}` : ''
      return <div className="project-queue-row" key={`${goal.kind}-${goal.id}-${i}`}>
        <span>{name}{levelText}</span><span className="dim mono">{showsLevel && !status.complete && status.ready ? '下一级：' : ''}{status.complete ? '已完成' : !status.ready ? '待前置完成'
          : status.missing.length ? `待供给：${status.missing.map(id => t(R.resources.must(id).nameKey)).join('、')}`
          : Number.isFinite(status.seconds) ? fmtDuration(status.seconds * 1000) : `${fmt(status.eta.div(3600))} 小时`}</span>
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
  const priority = game.activeGoal()
  const matchesPriority = (goal: typeof priority) => !!goal && !!priority && goal.kind === priority.kind && goal.id === priority.id
  const prioritized = rows.find(p => !projectProgress(game, p).complete && p.goals.some(matchesPriority))
  const active = prioritized ?? rows.find(p => !projectProgress(game, p).complete)
  const next = (prioritized && active?.goals.find(matchesPriority)) ?? active?.goals.find(goal => !goalStatus(game, goal).complete)
  const status = next && goalStatus(game, next)
  const investmentName = next?.kind === 'research' ? t(R.research.get(next.id)?.nameKey ?? next.id)
    : next?.kind === 'upgrade' ? t(R.upgrades.get(next.id)?.nameKey ?? next.id) : undefined
  return <>
    {active && <div className="project-queue">
      <strong>{prioritized ? '当前工程' : '下一工程'} · {active.title}</strong>
      <span className="dim"> · {Math.round(projectProgress(game, active).fraction * 100)}%</span>
      {investmentName && investmentName !== active.title && <span className="dim"> · 当前投资：{investmentName}</span>}
      {status && <span className="dim"> · {!status.ready ? '待前置完成' : game.canAfford(status.cost) ? '可完成当前投资'
        : status.missing.length ? `待供给：${status.missing.map(id => t(R.resources.must(id).nameKey)).join('、')}`
          : Number.isFinite(status.seconds) ? `预计 ${fmtDuration(status.seconds * 1000)} 筹齐` : `预计 ${fmt(status.eta.div(3600))} 小时筹齐`}</span>}
      {next?.kind === 'research' && <button className="btn small" onClick={() => onPick(next.id)}>查看目标与资金</button>}
    </div>}
    <details className="stage-projects">
    <summary>阶段工程 · {done}/{rows.length}{active && ` · ${active.title}`}</summary>
    <select className="field" aria-label="工程章节" value={chapter} onChange={e => setSelected(Number(e.target.value))}>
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
  </>
}
