import { useState } from 'react'
import { R } from '../../core/registry'
import { goalComplete, goalProgress, goalStatus } from '../../core/economy/goals'
import type { ProgressGoal } from '../../core/economy/goals'
import { projectProgress } from '../../content/economy/projects'
import { albumCommission } from '../../content/economy/chapter6'
import { createSubarraySample, subarrayReferences, type SubarraySample } from '../../content/economy/subarray-samples'
import { fmt, fmtDuration } from '../../core/math/format'
import { t } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useTicker } from '../store'
import { useLibrarySummaries } from '../blueprint/useLibrarySummaries'

const goalName = (goal: ProgressGoal) => goal.kind === 'research' ? t(R.research.get(goal.id)?.nameKey ?? goal.id)
  : goal.kind === 'upgrade' ? t(R.upgrades.get(goal.id)?.nameKey ?? goal.id)
    : goal.kind === 'star' ? t(R.stars.get(goal.id)?.nameKey ?? goal.id)
      : goal.kind === 'album' ? `作品${goal.slot + 1} · ${t(`album.stage.${goal.stage}`)}`
        : goal.id === 'ability.crownInvestment' ? t('goal.flag.ability.crownInvestment') : '运行进阶地脉'

export function GoalQueue() {
  useGameChange(); useTicker(4)
  const [open, setOpen] = useState(false)
  if (!game.hasGrant('automation.queue')) return null
  const next = game.activeGoal()
  return <details className="project-queue" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>目标队列 · {game.state.automation.queue.length} 项{next && ` · 下一项：${goalName(next)}`}</summary>
    {open && <GoalQueueContents />}
  </details>
}

function GoalQueueContents() {
  useGameChange(); useTicker(4)
  const [currency,setCurrency]=useState('insight')
  const [source, setSource] = useState(''), [design, setDesign] = useState(''), [notice, setNotice] = useState('')
  const summaries = useLibrarySummaries(game)
  if (!game.hasGrant('automation.queue')) return null
  const queue = game.state.automation.queue
  const sources = game.state.blueprint.nodes.filter(n => n.type === 'sigil' && summaries.cache.get(n.design ?? '')?.kind === 'generator')
  const generators = game.state.designOrder.filter(id => summaries.cache.get(id)?.kind === 'generator')
  const move = (i: number) => {
    const copy = [...queue]; [copy[i - 1], copy[i]] = [copy[i], copy[i - 1]]; game.setAutomation({ queue: copy })
  }
  return <>
    <div className="supply-controls">
      <label><input type="checkbox" checked={game.state.automation.supply} onChange={e=>game.setAutomation({supply:e.target.checked,supplyCurrency:''})} /> 供给方案自动切换</label>
      <select className="field" aria-label="供给调度方式" value={game.state.automation.supplyMode} onChange={e => game.setAutomation({ supplyMode: e.target.value as 'goal' | 'weights', supplyCurrency: '' })}>
        <option value="goal">按目标资金缺口调度</option><option value="weights">按时间权重轮流生产</option>
      </select>
      <p className="dim">源阵预设沿用当前放大回路和阵位图，自动在原位更换生成阵。权重表示每分钟分配的生产时间。</p>
      <select className="field" aria-label="供给方案资源" value={currency} onChange={e=>setCurrency(e.target.value)}>
        {R.resources.all().filter(r=>!['stardust','crown','seal'].includes(r.id)).map(r=><option key={r.id} value={r.id}>{t(r.nameKey)}</option>)}
      </select>
      <select className="field" aria-label="供给源节点" value={source || sources[0]?.id || ''} onChange={e => setSource(e.target.value)}>
        {sources.map(n => <option key={n.id} value={n.id}>{n.id} · {game.state.designs[n.design!]?.name}</option>)}
      </select>
      <select className="field" aria-label="供给源阵图" value={design || generators[0] || ''} onChange={e => setDesign(e.target.value)}>
        {generators.map(id => <option key={id} value={id}>{game.state.designs[id].name}</option>)}
      </select>
      <button className="btn small" disabled={!sources.length || !generators.length} onClick={() => {
        const ok = game.saveSourcePlan(currency, `${t(R.resources.must(currency).nameKey)}源阵`, source || sources[0].id, design || generators[0])
        setNotice(ok ? '源阵预设已保存，源阵与串联放大器已改为共用输出。' : '请选用已解锁的生成阵；源阵与各放大器的输出需各自汇入同一入口。多支路可保存整张供给方案。')
      }}>保存源阵预设</button>
      {notice && <p className="dim" role="status">{notice}</p>}
      <button className="btn small" onClick={()=>game.saveSupplyPlan(currency,`${t(R.resources.must(currency).nameKey)}供给`)}>保存当前供给方案</button>
      {Object.entries(game.state.supplyPlans).map(([id,p])=><div className="project-queue-row" key={id}>
        <span>{p.name}{p.source ? ' · 原位' : ' · 整张蓝图'}</span><span className="mono dim">{fmt(game.supplyPlanValid(p)?game.supplyRates(p)[id]??0:0)}/秒</span>
        {game.state.automation.supplyMode === 'weights' && <input className="field" type="number" min={0} max={100} step={1} aria-label={`${p.name}时间权重`} value={game.state.automation.supplyWeights[id] ?? 0}
          onChange={e => game.setAutomation({ supplyWeights: { ...game.state.automation.supplyWeights, [id]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })} />}
        <button className="btn small" disabled={!game.supplyPlanValid(p)} onClick={()=>{game.setAutomation({supply:false});game.applySupplyPlan(p)}}>载入</button>
        <button className="btn small" aria-label={`移除 ${p.name}`} onClick={()=>game.removeSupplyPlan(id)}>×</button>
      </div>)}
    </div>
    {queue.length === 0 && <p className="dim">选择研究或阶段工程加入队列，使魔按顺序完成投资。</p>}
    {queue.map((goal, i) => {
      const status = goalStatus(game, goal)
      const name = goalName(goal)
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
  </>
}

export function Projects({ onPick }: { onPick: (id: string) => void }) {
  useTicker(4); useGameChange()
  const [selected, setSelected] = useState<number>()
  const [expanded, setExpanded] = useState(false)
  const chapter = selected ?? game.state.ward
  const rows = R.projects.all().filter(p => p.chapter === chapter)
  const done = rows.filter(p => projectProgress(game, p).complete).length
  const priority = game.activeGoal()
  const matchesPriority = (goal: typeof priority) => !!goal && !!priority && goal.kind === priority.kind && goal.id === priority.id
    && (goal.kind !== 'album' || priority.kind === 'album' && goal.slot === priority.slot)
  const prioritized = rows.find(p => !projectProgress(game, p).complete && p.goals.some(matchesPriority))
  const active = prioritized ?? rows.find(p => !projectProgress(game, p).complete)
  const next = (prioritized && active?.goals.find(matchesPriority)) ?? active?.goals.find(goal => !goalComplete(game, goal))
  // Research plans show earned reviews and materials; certify drawings on the album page.
  const status = next && next.kind !== 'album' ? goalStatus(game, next) : undefined
  const investmentName = next?.kind === 'research' ? t(R.research.get(next.id)?.nameKey ?? next.id)
    : next?.kind === 'upgrade' ? t(R.upgrades.get(next.id)?.nameKey ?? next.id) : undefined
  return <>
    {active && <div className="project-queue">
      <strong>{prioritized ? '当前工程' : '下一工程'} · {active.title}</strong>
      <span className="dim"> · {Math.round(projectProgress(game, active).fraction * 100)}%</span>
      {investmentName && investmentName !== active.title && <span className="dim"> · 当前投资：{investmentName}</span>}
      {status && <span className="dim"> · {!status.ready ? '待前置完成' : game.canAfford(status.cost) ? '可完成当前投资'
        : status.missing.length ? `待供给：${status.missing.map(id => t(R.resources.must(id).nameKey)).join('、')}`
          : Number.isFinite(status.seconds) ? `按当前供给约 ${fmtDuration(status.seconds * 1000)}` : `按当前供给约 ${fmt(status.eta.div(3600))} 小时`}</span>}
      {next?.kind === 'research' && <button className="btn small" onClick={() => onPick(next.id)}>查看目标与资金</button>}
      {next?.kind === 'album' && <span className="dim"> · 在图录中提交符合课题的作品</span>}
      {status?.ready && status.seconds > 3600 && <p className="dim">可先发展星尘与冕晶投资，或调整内核和放大回路。此估计按现有供给计算，后续成长会缩短筹资时间。</p>}
    </div>}
    {game.hasResearch('r.sub') && <SubarrayWorkbench />}
    <details className="stage-projects" onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary>阶段工程 · {done}/{rows.length}{active && ` · ${active.title}`}</summary>
    {expanded && <>
    <select className="field" aria-label="工程章节" value={chapter} onChange={e => setSelected(Number(e.target.value))}>
      {Array.from({ length: game.state.ward }, (_, i) => <option value={i + 1} key={i}>第 {i + 1} 章</option>)}
    </select>
    <div className="project-cards">
      {rows.map(p => {
        const status = projectProgress(game, p), next = p.goals.find(g => !goalComplete(game, g))
        const cost = next?.kind === 'album' ? albumCommission(game, next.slot, next.stage) : next ? goalProgress(game, next).cost : {}
        return <article key={p.id} data-search-title={p.title} data-search-text={p.description} className={`project-card ${status.complete ? 'complete' : ''}`}>
          <div><strong>{p.title}</strong><span className="mono">{Math.round(status.fraction * 100)}%</span></div>
          <progress max={1} value={status.fraction} /><p className="dim">{p.description}</p>
          {next && <div className="project-cost">{Object.entries(cost).map(([id, n]) => <span key={id}>{t(R.resources.must(id).nameKey)} {fmt(game.state.res[id])}/{fmt(n)}</span>)}</div>}
          <div className="project-actions">
            {p.goals.some(g => R.research.has(g.id)) && <button className="btn small" onClick={() => onPick(p.goals.find(g => R.research.has(g.id))!.id)}>查看研究</button>}
            {!status.complete && game.hasGrant('automation.queue') && <button className="btn small" onClick={() => p.goals.forEach(goal => { if (!goalComplete(game, goal)) game.enqueueGoal(goal) })}>加入队列</button>}
            {!status.complete && !next && <span className="dim">研修完成，可在图录中认可作品。</span>}
          </div>
        </article>
      })}
    </div><GoalQueue /></>}
    </details>
  </>
}

function SubarrayWorkbench() {
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState(''), [root, setRoot] = useState('')
  const policy = game.subTransfer(), depth = game.economicSubDepth()
  const coupling = { source: '面积与嵌入效率', structure: '逐层结构耦合', field: '逐层结构 · 外围共鸣',
    inscription: '逐层结构 · 外围共鸣与铭文', legacy: '已获逐层共鸣与铭文' }[policy.coupling]
  const examples: [SubarraySample, string, boolean][] = [
    ['fire', '炎核子阵', true], ['aether', '玄质子阵', true],
    ['curve', '曲线应用', game.hasResearch('r.arc')], ['cycle', '有限回环', game.stats.get('sub.cycles') > 0],
  ]
  return <details className="project-queue" onToggle={e => setOpen(e.currentTarget.open)}><summary>子阵工作台 · {depth} 层 · {policy.power === 1 ? '完整传递' : `阈值 ${fmt(policy.reference)}，指数 ${policy.power}`}</summary>
    {open && <>
    <p className="dim">每条引用路径最多展开 {depth} 层；超出部分保留末层本地阵核。下面的样机保存到阵图库，可继续修改并用于源阵预设。</p>
    <p className="dim">当前耦合：{coupling}。{policy.coupling !== 'legacy' && '内部铭文增强各层本地阵核；外围共鸣与跨阵铭文解锁后，在最外层增强引入的产出。'}</p>
    {examples.filter(([, , ready]) => ready).map(([kind, label]) => <button className="btn small" key={kind} onClick={() => {
      const ids = createSubarraySample(game, kind)
      game.checkUnlocks(); saveNow()
      if (ids.length) setRoot(ids.at(-1)!)
      setNotice(ids.length ? `已添加 ${ids.length} 张${label}样机。可把最外层设为生产源阵。` : '样机所需图元尚未解锁。')
    }}>添加{label}样机</button>)}
    {notice && <p role="status" className="dim">{notice}</p>}
    <label className="dim">引用层级 <select className="field" aria-label="查看子阵引用层级" value={root} onChange={e => setRoot(e.target.value)}>
      <option value="">选择阵图</option>{game.state.designOrder.map(id => <option key={id} value={id}>{game.state.designs[id].name}</option>)}
    </select></label>
    {root && subarrayReferences(game, root).map(r => <div key={`${r.id}:${r.depth}`} className="dim">{r.depth} 层 · {game.state.designs[r.id]?.name ?? '引用缺失'}{r.repeats ? ' · 有限回环' : ''}{r.depth === depth ? ' · 展开边界' : ''}</div>)}
    {root && <p className="dim">直接引用此图：{game.state.designOrder.filter(id => game.state.designs[id].doc.shapes.some(s => !s.guide && s.prim === 'sub' && `d${s.p.did}` === root)).map(id => game.state.designs[id].name).join('、') || '暂无'}</p>}
    </>}
  </details>
}
