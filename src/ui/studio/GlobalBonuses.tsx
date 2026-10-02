import { R } from '../../core/registry'
import { ELEMENTS, type SigilAnalysis } from '../../core/sigil/types'
import { fmt, fmtMul } from '../../core/math/format'
import { modValue, type StatResult } from '../../core/stats/stats'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { ruleDesc, statName } from '../kit/ruleText'
import { useStudio } from './studioStore'
import { bonusSourceName, gatedBonusRules } from './bonusInfo'
import { designRates } from './metrics'

function Sources({ parts }: { parts: StatResult['parts'] }) {
  const nf = useUI(s => s.settings.numberFormat)
  return parts.length ? <div className="an-bonus-sources">{parts.map((p, i) => (
    <div key={`${p.source}:${i}`}><span>{bonusSourceName(p.source)}</span><span className="mono">{
      p.op === 'mul' ? fmtMul(p.d, nf) : `${p.op === 'add' ? (p.d.lt(0) ? '' : '+') : p.op === 'pow' ? '^' : '='}${fmt(p.d, nf)}`
    }</span></div>
  ))}</div> : <p className="an-bonus-note">{t('studio.bonuses.base')}</p>
}

export function GlobalBonuses({ analysis: a, pending }: { analysis: SigilAnalysis; pending: boolean }) {
  useGameChange()
  useTicker(2)
  const nf = useUI(s => s.settings.numberFormat)
  const focusCodex = useUI(s => s.focusCodex)
  const trial = useStudio(s => s.trial)
  const stats = ['output.mul', 'k', ...ELEMENTS.map(e => `${e}.mul`), 'ampT.mul']
  const tunes = game.stats.modifiers().filter(m => m.stat.startsWith('tune.'))
  const trialDef = trial ? R.trials.get(trial) : undefined
  const tier = trialDef ? game.trialCtx(trialDef).wardTier ?? game.state.ward : game.state.ward
  const gates = gatedBonusRules(a, tier)
  const rates = designRates(a)
  const futureStars = R.stars.all().filter(s => !game.state.stars.includes(s.id) && s.mods?.some(m => stats.includes(m.stat) || m.stat.startsWith('tune.')))
  return <div className="an-lines an-bonuses scroll" role="tabpanel" id="studio-global-panel" aria-labelledby="studio-global-tab">
    <p className="an-bonus-note">{t('studio.bonuses.help')}</p>
    {trial && <p className="an-bonus-note ley">{t('studio.bonuses.trial')}</p>}
    {!trial && !pending && a.kind === 'generator' && a.total > 0 && <>
      <div className="eyebrow an-eyebrow">{t('studio.bonuses.effective')}</div>
      <p className="an-bonus-note">{t('studio.bonuses.effective.help')}</p>
      <div className="an-bonus-sources">{ELEMENTS.filter(e => a.output[e] > 0).map(e => <div key={e}><span>{t(`res.${e}`)}</span><span className="mono gold">{fmtMul(rates[e].div(a.output[e]), nf)}</span></div>)}</div>
    </>}
    <div className="eyebrow an-eyebrow">{t('studio.bonuses.production')}</div>
    {stats.map(id => {
      const result = game.stats.result(id)
      const relevant = a.kind === 'amplifier' ? id === 'ampT.mul' : id === 'output.mul' || id === 'k' ? ELEMENTS.some(e => e !== 'aether' && a.output[e] > 0) : ELEMENTS.some(e => id === `${e}.mul` && a.output[e] > 0)
      return <details className="an-bonus" key={id}>
        <summary><span>{ELEMENTS.some(e => id === `${e}.mul`) ? t('studio.bonuses.element', { name: `res.${id.slice(0, -4)}` }) : statName(id)}</span><span className="mono gold">{id === 'k' ? fmt(result.d, nf) : fmtMul(result.d, nf)}</span></summary>
        <p className="an-bonus-note">{t(trial ? 'studio.bonuses.trial.reserve' : relevant && !pending ? 'studio.bonuses.applies' : 'studio.bonuses.reserve')}</p>
        {id === 'output.mul' || id === 'k' ? <p className="an-bonus-note">{t('studio.bonuses.four')}</p> : null}
        <Sources parts={result.parts} />
      </details>
    })}
    {tunes.length > 0 && <>
      <div className="eyebrow an-eyebrow">{t('studio.bonuses.tunings')}</div>
      {[...new Set(tunes.map(m => m.stat))].map(id => <details className="an-bonus" key={id}>
        <summary><span>{statName(id) === id ? t('studio.bonuses.parameter') : statName(id)}</span></summary>
        <Sources parts={tunes.filter(m => m.stat === id).map(m => ({ ...m, d: modValue(m) }))} />
      </details>)}
    </>}
    <details className="an-bonus-section">
    <summary className="eyebrow an-eyebrow">{t('studio.bonuses.future')}</summary>
    {futureStars.length ? futureStars.map(star => <details className="an-bonus" key={star.id}>
      <summary><span>{t(star.nameKey)}</span><span className="an-bonus-state ley">{t('studio.bonuses.unpurchased')}</span></summary>
      <p className="an-bonus-note">{t(star.descKey)}</p>
      <p className="an-bonus-note">{t('studio.bonuses.star.cost', { cost: fmt(star.cost, nf), currency: `res.${game.starCurrency(star.id)}` })}</p>
      <p className="an-bonus-note">{t('studio.bonuses.star.sky', { sky: `stars.sky.${star.sky ?? 'I'}` })}</p>
      {(star.tier ?? 1) > 1 && <p className="an-bonus-note">{t('studio.bonuses.require', { name: `ward.${star.tier}` })}</p>}
      {star.requires.length > 0 && <p className="an-bonus-note">{t('studio.bonuses.star.requires', { names: star.requires.map(id => t(R.stars.must(id).nameKey)).join('、') })}</p>}
    </details>) : <p className="an-bonus-note">{t('studio.bonuses.future.done')}</p>}
    </details>
    <div className="eyebrow an-eyebrow">{t('studio.bonuses.gates')}</div>
    <p className="an-bonus-note">{t('studio.bonuses.gates.help', { tier })}</p>
    {gates.map(({ rule, locked, active }) => <details className={`an-bonus ${locked ? 'locked' : ''}`} key={rule.id}>
      <summary><span>{t(rule.nameKey)}</span><span className={`an-bonus-state ${locked ? 'ley' : active && !pending ? 'gold' : 'dim'}`}>{t(locked ? 'studio.bonuses.locked' : active && !pending ? 'studio.bonuses.active' : 'studio.bonuses.ready', { tier: rule.tier! })}</span></summary>
      <p className="an-bonus-note">{ruleDesc(rule, a.kind)}</p>
      <p className="an-bonus-note">{t('studio.bonuses.require', { name: R.wardTiers.all().find(w => w.tier === rule.tier)?.nameKey ?? `ward.${rule.tier}` })}</p>
      <button className="btn sm" onClick={() => focusCodex(rule.id)}>{t('studio.bonuses.codex')}</button>
    </details>)}
  </div>
}
