import { useState } from 'react'
import { R } from '../../core/registry'
import { goalComplete, goalProgress, goalStatus } from '../../core/economy/goals'
import type { ProgressGoal } from '../../core/economy/goals'
import { projectProgress } from '../../content/economy/projects'
import { albumCommission } from '../../content/economy/chapter6'
import { createSubarraySample, subarrayReferences, type SubarraySample } from '../../content/economy/subarray-samples'
import { fmt } from '../../core/math/format'
import { listSeparator, fmtDuration, localizeText, t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useTicker } from '../store'
import { useLibrarySummaries } from '../blueprint/useLibrarySummaries'
import { guideFact } from '../guide/facts'

const goalName = (goal: ProgressGoal) => goal.kind === 'research' ? t(R.research.get(goal.id)?.nameKey ?? goal.id)
  : goal.kind === 'upgrade' ? t(R.upgrades.get(goal.id)?.nameKey ?? goal.id)
    : goal.kind === 'star' ? t(R.stars.get(goal.id)?.nameKey ?? goal.id)
      : goal.kind === 'album' ? t('ui.text.4d292d6762', { p0: goal.slot + 1, p1: t(`album.stage.${goal.stage}`) })
        : goal.id === 'ability.crownInvestment' ? t('goal.flag.ability.crownInvestment') : t('ui.text.a89e93f085')

export function GoalQueue() {
  useLocale()
  useGameChange(); useTicker(4)
  const [open, setOpen] = useState(false)
  if (!game.hasGrant('automation.queue')) return null
  const next = game.activeGoal()
  return <details className="project-queue" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t('ui.text.5ae2753252')}{game.state.automation.queue.length}{t('ui.text.64728a7727')}{next && t('ui.text.463c3729b7', { p0: goalName(next) })}</summary>
    {open && <GoalQueueContents />}
  </details>
}

function GoalQueueContents() {
  useLocale()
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
      <label><input type="checkbox" checked={game.state.automation.supply} onChange={e=>game.setAutomation({supply:e.target.checked,supplyCurrency:''})} />{t('ui.text.9460344540')}</label>
      <select className="field" aria-label={t('ui.text.fe0e5157b9')} value={game.state.automation.supplyMode} onChange={e => game.setAutomation({ supplyMode: e.target.value as 'goal' | 'weights', supplyCurrency: '' })}>
        <option value="goal">{t('ui.text.32db8a726b')}</option><option value="weights">{t('ui.text.05455c2b33')}</option>
      </select>
      <p className="dim">{t('ui.text.cacf640307')}</p>
      <select className="field" aria-label={t('ui.text.17061eee56')} value={currency} onChange={e=>setCurrency(e.target.value)}>
        {R.resources.all().filter(r=>!['stardust','crown','seal'].includes(r.id)).map(r=><option key={r.id} value={r.id}>{t(r.nameKey)}</option>)}
      </select>
      <select className="field" aria-label={t('ui.text.3f7a73af81')} value={source || sources[0]?.id || ''} onChange={e => setSource(e.target.value)}>
        {sources.map(n => <option key={n.id} value={n.id}>{n.id} · {game.state.designs[n.design!]?.name}</option>)}
      </select>
      <select className="field" aria-label={t('ui.text.c6fd631acd')} value={design || generators[0] || ''} onChange={e => setDesign(e.target.value)}>
        {generators.map(id => <option key={id} value={id}>{game.state.designs[id].name}</option>)}
      </select>
      <button className="btn small" disabled={!sources.length || !generators.length} onClick={() => {
        const ok = game.saveSourcePlan(currency, t('ui.text.5782533be0', { p0: t(R.resources.must(currency).nameKey) }), source || sources[0].id, design || generators[0])
        setNotice(ok ? t('ui.text.73f5003262') : t('ui.text.9bcfb2525f'))
      }}>{t('ui.text.6b3a7c3273')}</button>
      {notice && <p className="dim" role="status">{notice}</p>}
      <button className="btn small" onClick={()=>game.saveSupplyPlan(currency,t('ui.text.c434e2f48f', { p0: t(R.resources.must(currency).nameKey) }))}>{t('ui.text.c28b650e2a')}</button>
      {Object.entries(game.state.supplyPlans).map(([id,p])=><div className="project-queue-row" key={id}>
        <span>{p.name}{p.source ? t('ui.text.7fe6541e0f') : t('ui.text.3d065efd08')}</span><span className="mono dim">{fmt(game.supplyPlanValid(p)?game.supplyRates(p)[id]??0:0, undefined, true)}{t('ui.text.a3ab7f188d')}</span>
        {game.state.automation.supplyMode === 'weights' && <input className="field" type="number" min={0} max={100} step={1} aria-label={t('ui.text.7632972bdc', { p0: p.name })} value={game.state.automation.supplyWeights[id] ?? 0}
          onChange={e => game.setAutomation({ supplyWeights: { ...game.state.automation.supplyWeights, [id]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })} />}
        <button className="btn small" disabled={!game.supplyPlanValid(p)} onClick={()=>{game.setAutomation({supply:false});game.applySupplyPlan(p)}}>{t('ui.text.da4738cea0')}</button>
        <button className="btn small" aria-label={t('ui.text.40a0d2d411', { p0: p.name })} onClick={()=>game.removeSupplyPlan(id)}>×</button>
      </div>)}
    </div>
    {queue.length === 0 && <p className="dim">{t('ui.text.bc50f38517')}</p>}
    {queue.map((goal, i) => {
      const status = goalStatus(game, goal)
      const name = goalName(goal)
      const researchMax = goal.kind === 'research' ? R.research.get(goal.id)?.levels ?? 1 : 1
      const showsLevel = goal.kind === 'upgrade' || goal.kind === 'research' && researchMax > 1
      const currentLevel = goal.kind === 'research' ? game.researchLevel(goal.id) : game.state.upgrades[goal.id] ?? 0
      const targetLevel = goal.kind === 'research' ? Math.min(goal.level ?? researchMax, researchMax) : goal.kind === 'upgrade' ? goal.level ?? 1 : 0
      const levelText = showsLevel ? ` · ${t('codex.lv', { l: currentLevel })} → ${t('codex.lv', { l: targetLevel })}` : ''
      return <div className="project-queue-row" key={`${goal.kind}-${goal.id}-${i}`}>
        <span>{name}{levelText}</span><span className="dim mono">{showsLevel && !status.complete && status.ready ? t('ui.text.95da88e7d3') : ''}{status.complete ? t('ui.text.e99b48a29b') : !status.ready ? t('ui.text.135a4ea311')
          : status.missing.length ? t('ui.text.0e40534a38', { p0: status.missing.map(id => t(R.resources.must(id).nameKey)).join(listSeparator()) })
          : Number.isFinite(status.seconds) ? fmtDuration(status.seconds * 1000) : t('ui.text.68214ac0af', { p0: fmt(status.eta.div(3600)) })}</span>
        {i > 0 && <button className="btn small" aria-label={t('ui.text.f726c584cb', { p0: name })} onClick={() => move(i)}>↑</button>}
        <button className="btn small" aria-label={t('ui.text.40a0d2d411', { p0: name })} onClick={() => game.setAutomation({ queue: queue.filter((_, j) => j !== i) })}>×</button>
      </div>
    })}
  </>
}

export function Projects({ onPick }: { onPick: (id: string) => void }) {
  useLocale()
  useTicker(4); useGameChange()
  const [selected, setSelected] = useState<number>()
  const [expanded, setExpanded] = useState(false)
  const viewResearch = (id: string) => { setExpanded(false); onPick(id) }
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
    <details className="stage-projects" open={expanded} onToggle={e => {
      const open = e.currentTarget.open
      setExpanded(open)
      if (open) guideFact('projects-open')
    }}>
    <summary data-guide="stage-projects">{t('ui.text.5f986f2542')}{done}/{rows.length}{active && <span className="cx-project-caption"> · {localizeText(active.title)}</span>}</summary>
    {expanded && <>
    <select className="field" aria-label={t('ui.text.bd71a456cf')} value={chapter} onChange={e => setSelected(Number(e.target.value))}>
      {Array.from({ length: game.state.ward }, (_, i) => <option value={i + 1} key={i}>{t('codex.chapter', { n: i + 1 })}</option>)}
    </select>
    <div className="project-cards">
      {rows.map(p => {
        const status = projectProgress(game, p), next = p.goals.find(g => !goalComplete(game, g))
        const researchGoals = p.goals.filter(g => g.kind === 'research' && R.research.has(g.id))
        const research = researchGoals.find(g => !goalComplete(game, g)) ?? researchGoals[0]
        const cost = next?.kind === 'album' ? albumCommission(game, next.slot, next.stage) : next ? goalProgress(game, next).cost : {}
        return <article key={p.id} data-search-title={localizeText(p.title)} data-search-text={localizeText(p.description)} className={`project-card ${status.complete ? 'complete' : ''}`}>
          <div><strong>{localizeText(p.title)}</strong><span className="mono">{Math.round(status.fraction * 100)}%</span></div>
          <progress max={1} value={status.fraction} /><p className="dim">{localizeText(p.description)}</p>
          {next && <div className="project-cost">{Object.entries(cost).map(([id, n]) => <span key={id}>{t(R.resources.must(id).nameKey)} {fmt(game.state.res[id])}/{fmt(n)}</span>)}</div>}
          <div className="project-actions">
            {research && <button className="btn small" onClick={() => viewResearch(research.id)}>{t('ui.text.d249df5abf')}</button>}
            {!status.complete && game.hasGrant('automation.queue') && <button className="btn small" onClick={() => p.goals.forEach(goal => { if (!goalComplete(game, goal)) game.enqueueGoal(goal) })}>{t('ui.text.14ecd45d83')}</button>}
            {!status.complete && !next && <span className="dim">{t('ui.text.7b713d775f')}</span>}
          </div>
        </article>
      })}
    </div><GoalQueue /></>}
    </details>
    {active && <div className="project-queue">
      <strong>{prioritized ? t('ui.text.575bf963d9') : t('ui.text.0f0217a59d')} · {localizeText(active.title)}</strong>
      <span className="dim"> · {Math.round(projectProgress(game, active).fraction * 100)}%</span>
      {investmentName && investmentName !== localizeText(active.title) && <span className="dim">{t('ui.text.15e2b9d01a')}{investmentName}</span>}
      {status && <span className="dim"> · {!status.ready ? t('ui.text.135a4ea311') : game.canAfford(status.cost) ? t('ui.text.4c63a4d1c6')
        : status.missing.length ? t('ui.text.0e40534a38', { p0: status.missing.map(id => t(R.resources.must(id).nameKey)).join(listSeparator()) })
          : Number.isFinite(status.seconds) ? t('ui.text.ea92a3d101', { p0: fmtDuration(status.seconds * 1000) }) : t('ui.text.02d23af216', { p0: fmt(status.eta.div(3600)) })}</span>}
      {next?.kind === 'research' && <button className="btn small" onClick={() => viewResearch(next.id)}>{t('ui.text.468f8162a9')}</button>}
      {next?.kind === 'album' && <span className="dim">{t('ui.text.700b8188ae')}</span>}
      {status?.ready && status.seconds > 3600 && <p className="dim">{t('ui.text.22ae6ec54d')}</p>}
    </div>}
    {game.hasResearch('r.sub') && <SubarrayWorkbench />}
  </>
}

function SubarrayWorkbench() {
  useLocale()
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState(''), [root, setRoot] = useState('')
  const policy = game.subTransfer(), depth = game.economicSubDepth()
  const coupling = { source: t('ui.text.53d3cad21b'), structure: t('ui.text.ff98258423'), field: t('ui.text.107aed674c'),
    inscription: t('ui.text.731d3744e9'), legacy: t('ui.text.0f614b2713') }[policy.coupling]
  const examples: [SubarraySample, string, boolean][] = [
    ['fire', t('ui.text.c4c7fff037'), true], ['aether', t('ui.text.4e3c2710ff'), true],
    ['curve', t('ui.text.196f7c6eb8'), game.hasResearch('r.arc')], ['cycle', t('rs.sub.cycle'), game.stats.get('sub.cycles') > 0],
  ]
  return <details className="project-queue" onToggle={e => setOpen(e.currentTarget.open)}><summary>{t('ui.text.871cfa7817')}{depth}{t('ui.text.d9ed326b27')}{policy.power === 1 ? t('rs.sub.full') : t('ui.text.f8a2d3c9b5', { p0: fmt(policy.reference), p1: policy.power })}</summary>
    {open && <>
    <p className="dim">{t('ui.text.e4ceb1b401')}{depth}{t('ui.text.afaff784c9')}</p>
    <p className="dim">{t('ui.text.0b5e5288ad')}{coupling}。{policy.coupling !== 'legacy' && t('ui.text.84ddddaddf')}</p>
    {examples.filter(([, , ready]) => ready).map(([kind, label]) => <button className="btn small" key={kind} onClick={() => {
      const ids = createSubarraySample(game, kind)
      game.checkUnlocks(); saveNow()
      if (ids.length) setRoot(ids.at(-1)!)
      setNotice(ids.length ? t('ui.text.cd3390894b', { p0: ids.length, p1: label }) : t('ui.text.37b98689bd'))
    }}>{t('ui.text.94191ce210')}{label}{t('ui.text.7dd065decb')}</button>)}
    {notice && <p role="status" className="dim">{notice}</p>}
    <label className="dim">{t('ui.text.b17071f822')}<select className="field" aria-label={t('ui.text.3532e613bc')} value={root} onChange={e => setRoot(e.target.value)}>
      <option value="">{t('ui.text.d3732cc48b')}</option>{game.state.designOrder.map(id => <option key={id} value={id}>{game.state.designs[id].name}</option>)}
    </select></label>
    {root && subarrayReferences(game, root).map(r => <div key={`${r.id}:${r.depth}`} className="dim">{r.depth}{t('ui.text.d9ed326b27')}{game.state.designs[r.id]?.name ?? t('ui.text.25727249ba')}{r.repeats ? t('ui.text.fa1dd2f485') : ''}{r.depth === depth ? t('ui.text.7a93ecb1c1') : ''}</div>)}
    {root && <p className="dim">{t('ui.text.8c4e03ce56')}{game.state.designOrder.filter(id => game.state.designs[id].doc.shapes.some(s => !s.guide && s.prim === 'sub' && `d${s.p.did}` === root)).map(id => game.state.designs[id].name).join(listSeparator()) || t('ui.text.5dbd015496')}</p>}
    </>}
  </details>
}
