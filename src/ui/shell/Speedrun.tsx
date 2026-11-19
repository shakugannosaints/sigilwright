import { GlossaryText, Help, Tip } from '../kit/Tip'
import { useState } from 'react'
import { R } from '../../core/registry'
import { speedrunTime, type SpeedrunAction } from '../../core/economy/speedrun'
import { listSeparator, t, useLocale } from '../../i18n'
import { fmtQuality } from '../../core/math/format'
import { APP_VERSION } from '../about'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import './speedrun.css'

export function SpeedrunBadge() {
  useLocale()
  useGameChange()
  useTicker(2)
  const open = useUI(s => s.setModal)
  const run = game.state.speedrun
  if (!run) return null
  return <Tip content={t('speedrun.open')}><button className="btn ghost sm speedrun-badge mono" onClick={() => open({ kind: 'speedrun' })} aria-label={t('speedrun.open')}>
    {t('speedrun.name')} · {speedrunTime(run.finishedAt ?? run.elapsed)}
  </button></Tip>
}

function actionText(action: SpeedrunAction): string {
  const d = action.data
  const id = String(d.id ?? '')
  const title = t(`speedrun.action.${action.type}`)
  const name = String(d.name ?? '')
  switch (action.type) {
    case 'upgrade': return `${title} · ${t(R.upgrades.get(id)?.nameKey ?? id)} Lv.${d.from} → ${d.to}`
    case 'research': return `${title} · ${t(R.research.get(id)?.nameKey ?? id)}${d.level ? ` Lv.${d.level}` : ''}`
    case 'star': return `${title} · ${t(R.stars.get(id)?.nameKey ?? id)}`
    case 'trial': return `${title} · ${t(R.trials.get(id)?.nameKey ?? id)} · P ${fmtQuality(Number(d.score ?? 0))}`
    case 'ward': return `${title} · ${t('speedrun.ward', { n: d.tier as number })}`
    case 'reforge': case 'ascend': case 'unity': return `${title} · +${d.gain}`
    case 'design-create': case 'design-save': case 'design-delete': return `${title} · ${name}`
    case 'node-add': case 'node-config': return `${title} · ${name || t(R.nodes.get(String(d.type))?.nameKey ?? String(d.type))}`
    case 'node-remove': return `${title} · ${Array.isArray(d.nodes) ? d.nodes.length : 0}`
    case 'album': case 'album-remove': return `${title} · ${name} · ${t('speedrun.albumSlot', { n: Number(d.slot) + 1 })}`
    case 'familiar': return `${title} · ${t(R.familiars.get(id)?.nameKey ?? id)} · ${t(d.enabled ? 'speedrun.enabled' : 'speedrun.disabled')}`
    case 'discovery': {
      const names = (['rules', 'techniques', 'named', 'ley'] as const).flatMap(k => (d[k] as string[] | undefined ?? []).map(x => {
        const def = k === 'rules' ? R.rules.get(x) : k === 'techniques' ? R.techniques.get(x) : k === 'named' ? R.named.get(x) : R.leyNamed.get(x)
        return t(def?.nameKey ?? x)
      }))
      return `${title} · ${names.join(listSeparator())}`
    }
    case 'pin': return `${title} · ${t(d.enabled ? 'speedrun.enabled' : 'speedrun.disabled')}`
    default: return title
  }
}

export function SpeedrunPanel() {
  useLocale()
  useGameChange()
  useTicker(2)
  const [page, setPage] = useState(0)
  const [latest, setLatest] = useState(true)
  const run = game.state.speedrun
  if (!run) return <p className="dim"><GlossaryText>{t('speedrun.normal')}</GlossaryText></p>
  const pages = Math.max(1, Math.ceil(run.steps.length / 20))
  const current = latest ? pages - 1 : Math.min(page, pages - 1)
  const jump = (p: number) => { setLatest(p === pages - 1); setPage(p) }
  const download = () => {
    const data = { format: 'sigilwright-speedrun-1', gameVersion: APP_VERSION, created: game.state.created, ...run }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `sigilwright-speedrun-${game.state.created}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <div className="speedrun-panel">
    <div className="speedrun-summary"><span className="chip gold">{t(run.finishedAt === undefined ? 'speedrun.paused' : 'speedrun.finished')}</span><strong className="mono">{speedrunTime(run.finishedAt ?? run.elapsed)}</strong><span className="dim">{t('speedrun.steps', { n: run.steps.length })}</span></div>
    <p className="speedrun-help dim">{t('speedrun.economy', { n: run.economyVersion ?? 1 })}</p>
    <div className="an-eyebrow-row">{t('speedrun.name')}<Help title={t('speedrun.name')} article="speedrun" section="timing">{t('speedrun.brief')}</Help></div>
    <button className="btn sm" onClick={download}>{t('speedrun.export')}</button>
    <div className="speedrun-pages">
      <button className="btn ghost sm" disabled={current === 0} onClick={() => jump(current - 1)}>{t('speedrun.prev')}</button>
      <span className="mono">{current + 1} / {pages}</span>
      <button className="btn ghost sm" disabled={current === pages - 1} onClick={() => jump(current + 1)}>{t('speedrun.next')}</button>
      <button className="btn ghost sm" disabled={latest} onClick={() => { setLatest(true) }}>{t('speedrun.latest')}</button>
    </div>
    <ol className="speedrun-steps" start={current * 20 + 1}>
      {run.steps.slice(current * 20, current * 20 + 20).map(step => <li key={step.seq}>
        <div className="speedrun-step-head"><span className="mono">{speedrunTime(step.at)}</span><span className="chip">{t(`speedrun.source.${step.source}`)}</span><span className="dim">{t('speedrun.ward', { n: step.ward })}</span></div>
        {step.actions.map((action, i) => <p key={i}>{actionText(action)}</p>)}
      </li>)}
    </ol>
  </div>
}
