import { t } from '../../i18n'
import { fmt } from '../../core/math/format'
import { analyzeThreshold, canResearchThreshold, enterN0, graduated, researchThreshold, THRESHOLD_RESEARCH } from '../../core/infinity/threshold'
import { game, saveNow } from '../runtime'
import { useUI } from '../store'

export function ThresholdReadout() {
  const a = analyzeThreshold(game)
  return <div className="inf-threshold-readout" aria-label={t('infinity.threshold.readout')}>
    <div><span>{t('infinity.threshold.smallest')}</span><strong className="mono">{a.precision ? fmt(a.precision, 'scientific', true) : t('infinity.threshold.anyScale')}</strong></div>
    <div><span>{t('infinity.threshold.depth')}</span><strong className="mono">{a.depthLimit ?? '∞'}</strong></div>
    <div><span>{t('infinity.threshold.retention')}</span><strong className={`mono ${a.retained ? 'good' : ''}`}>×{a.gain.toFixed(2)}</strong></div>
    <p>{t(a.ready ? 'infinity.threshold.ready' : `infinity.threshold.stop.${a.stop}`, { n: a.layers ?? '∞' })}</p>
  </div>
}

export function ThresholdPanel({ persist }: { persist(): void }) {
  const s = game.state.infinity!, a = analyzeThreshold(game), nf = useUI(u => u.settings.numberFormat)
  const complete = s.thresholdStudies.length === THRESHOLD_RESEARCH.length
  return <div className="inf-studies inf-threshold-studies">
    <p className="inf-study-intro">{t('infinity.threshold.intro')}</p>
    <p className={`inf-condition ${graduated(game) ? 'good' : ''}`}>{t(graduated(game) ? 'infinity.threshold.graduated' : 'infinity.threshold.graduateFirst')}</p>
    {THRESHOLD_RESEARCH.map((r, i) => {
      const learned = s.thresholdStudies.includes(r.id), prior = r.requires.every(id => s.thresholdStudies.includes(id))
      return <article className={`inf-study ${learned ? 'learned' : ''} ${!prior ? 'later' : ''}`} key={r.id}>
        <div className="inf-study-heading"><span className="mono">{String(i + 1).padStart(2, '0')}</span><h3>{t(`infinity.threshold.study.${r.id}`)}</h3>{learned && <span className="inf-learned">✓</span>}</div>
        <p>{t(`infinity.threshold.desc.${r.id}`)}</p>
        {!learned && <>
          {!prior && <div className="inf-prerequisite">{t('infinity.requires', { names: t(`infinity.threshold.study.${r.requires.at(-1)}`) })}</div>}
          <div className="inf-costs">{Object.entries(r.cost).map(([id, n]) => <span key={id} className={game.state.res[id]?.gte(n) ? 'enough' : ''}>{t(`res.${id}`)} {fmt(game.state.res[id] ?? 0, nf)} / {fmt(n, nf)}</span>)}</div>
          <button className="btn primary sm" disabled={!canResearchThreshold(game, r.id)} onClick={() => { if (researchThreshold(game, r.id)) persist() }}>{t('infinity.researchAction', { name: t(`infinity.threshold.study.${r.id}`) })}</button>
        </>}
      </article>
    })}
    <div className="inf-threshold-entry">
      <h3>{t('infinity.threshold.entry')}</h3>
      <ul className="inf-threshold-checks">
        {([[complete, 'foundation'], [a.cycle, 'cycle'], [a.retained, 'retained']] as const).map(([pass, key]) => <li key={key} className={pass ? 'good' : ''}>{pass ? '✓' : '◇'} {t(`infinity.threshold.check.${key}`)}</li>)}
      </ul>
      <p>{t('infinity.threshold.carry')}</p>
      <p>{t('infinity.threshold.reset')}</p>
      <button className="btn primary" disabled={!a.ready} onClick={() => { if (enterN0(game)) saveNow() }}>{t('infinity.threshold.enter')}</button>
    </div>
  </div>
}
