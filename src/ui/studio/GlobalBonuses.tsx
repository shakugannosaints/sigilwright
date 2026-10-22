import { GlossaryText } from '../kit/Tip'
import { R } from '../../core/registry'
import { useMemo } from 'react'
import { ELEMENTS, type SigilAnalysis } from '../../core/sigil/types'
import { fmt, fmtMul, fmtPct } from '../../core/math/format'
import { modValue, type StatResult } from '../../core/stats/stats'
import { listSeparator, hasKey, t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { ruleDesc, ruleParams, statName } from '../kit/ruleText'
import { useStudio } from './studioStore'
import { bonusSourceName, gatedBonusRules } from './bonusInfo'
import { designRates } from './metrics'
import { amplifierCapacity } from '../../content/economy/nodes'
import Decimal from 'break_eternity.js'
import type { EconomicPreview } from '../sigil/economicPreview'

function Sources({ parts }: { parts: StatResult['parts'] }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  return parts.length ? <div className="an-bonus-sources">{parts.map((p, i) => (
    <div key={`${p.source}:${i}`}><span>{bonusSourceName(p.source)}</span><span className="mono">{
      p.op === 'mul' ? fmtMul(p.d, nf) : `${p.op === 'add' ? (p.d.lt(0) ? '' : '+') : p.op === 'pow' ? '^' : '='}${fmt(p.d, nf)}`
    }</span></div>
  ))}</div> : <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.base')}</GlossaryText></p>
}

export function GlobalBonuses({ analysis: a, pending }: { analysis: SigilAnalysis & { economy?: EconomicPreview }; pending: boolean }) {
  useLocale()
  useGameChange()
  useTicker(2)
  const nf = useUI(s => s.settings.numberFormat)
  const focusCodex = useUI(s => s.focusCodex)
  const trial = useStudio(s => s.trial)
  const stats = ['output.mul', 'k', ...ELEMENTS.map(e => `${e}.mul`), 'ampT.mul', 'condense.mul', 'insight.mul', 'stardust.mul', 'crown.mul', 'seal.mul']
  const conditions = ['amp.chain', 'amp.efficiency', 'amp.fullDepth', 'capacity', 'precision', 'symCap', 'junctionCap', 'sub.economicDepth', 'sub.depth', 'slots', 'precision.keep', 'ins.slots', 'ins.cap', 'ins.a', 'ins.p', 'ins.capRatio', 'ley.lines', 'ley.tol', 'ley.lens'].filter(id => R.stats.has(id))
  const tunes = game.stats.modifiers().filter(m => m.stat.startsWith('tune.'))
  const trialDef = trial ? R.trials.get(trial) : undefined
  const ctx = trialDef ? game.trialCtx(trialDef) : game.ctx()
  const tier = ctx.wardTier ?? game.state.ward
  const gates = gatedBonusRules(a, tier)
  const rates = designRates(a, game)
  const output = a.economy?.output ?? a.output
  const futureStars = R.stars.all().filter(s => !game.state.stars.includes(s.id) && s.mods?.some(m => stats.includes(m.stat) || conditions.includes(m.stat) || m.stat.startsWith('tune.')))
  const isRelevant = (id: string) => ['condense.mul', 'insight.mul', 'stardust.mul', 'crown.mul', 'seal.mul'].includes(id)
    ? a.kind === 'generator' && a.total > 0
    : a.kind === 'amplifier' ? id === 'ampT.mul' || id === 'output.mul' : id === 'output.mul' || id === 'k' ? ELEMENTS.some(e => e !== 'aether' && a.output[e] > 0) : ELEMENTS.some(e => id === `${e}.mul` && a.output[e] > 0)
  const renderStat = (id: string) => {
      const result = game.stats.result(id)
      const relevant = isRelevant(id)
      return <details className="an-bonus" key={id}>
        <summary><span>{ELEMENTS.some(e => id === `${e}.mul`) ? t('studio.bonuses.element', { name: `res.${id.slice(0, -4)}` }) : statName(id)}</span><span className="mono gold">{id === 'k' ? fmt(result.d, nf) : fmtMul(result.d, nf)}</span></summary>
        <p className="an-bonus-note"><GlossaryText>{t(trial ? 'studio.bonuses.trial.reserve' : relevant ? 'studio.bonuses.applies' : 'studio.bonuses.reserve')}</GlossaryText></p>
        {a.kind === 'generator' && (id === 'output.mul' || id === 'k') ? <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.four')}</GlossaryText></p> : null}
        <Sources parts={result.parts} />
      </details>
  }
  return <div className="an-lines an-bonuses scroll" role="tabpanel" id="studio-global-panel" aria-labelledby="studio-global-tab" aria-busy={pending}>
    <div className="an-bonuses-status dim" role="status">{pending ? t('studio.analyzing') : ''}</div>
    <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.help')}</GlossaryText></p>
    {trial && <p className="an-bonus-note ley"><GlossaryText>{t('studio.bonuses.trial')}</GlossaryText></p>}
    {!trial && a.kind === 'generator' && ELEMENTS.some(e => new Decimal(output[e]).gt(0)) && <>
      <div className="eyebrow an-eyebrow">{t('studio.bonuses.effective')}</div>
      <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.effective.help')}</GlossaryText></p>
      <div className="an-bonus-sources">{ELEMENTS.filter(e => new Decimal(output[e]).gt(0)).map(e => <div key={e}><span>{t(`res.${e}`)}</span><span className="mono gold">{fmtMul(rates[e].div(output[e]), nf)}</span></div>)}</div>
      {ELEMENTS.some(e => e !== 'aether' && new Decimal(output[e]).gt(0)) && <div className="an-bonus-sources">
        <div><span>{t('studio.bonuses.resonance')}</span><span className="mono gold">{fmtMul(new Decimal(a.economy?.geometricFour ?? a.geometricFour).div(10).add(1).log2().mul(Math.max(0, game.stats.get('k') - 1)).add(1), nf)}</span></div>
        <div><span>{a.economy ? t('ui.text.608a3ab2c0') : t('studio.bonuses.resonanceBase')}</span><span className="mono">{fmt(a.economy?.geometricFour ?? a.geometricFour, nf)}{a.economy ? '' : ' P'}</span></div>
      </div>}
    </>}
    <details className="an-bonus-section">
    <summary className="eyebrow an-eyebrow">{t('studio.bonuses.conditions')}</summary>
    {conditions.filter(id => !id.startsWith('amp.') || a.kind === 'amplifier').filter(id => !id.startsWith('ins.') || ctx.ins || game.stats.result(id).parts.length).filter(id => id !== 'precision.keep' || game.stats.get(id) > 0).map(id => {
      const result = game.stats.result(id)
      const key = `studio.bonuses.condition.${id}`
      const effective = id === 'precision' ? ctx.precision : id === 'capacity' ? a.capacity : id === 'symCap' ? ctx.symCap : id === 'junctionCap' ? ctx.junctionCap : result.value
      return <details className="an-bonus" key={id}>
        <summary><span>{hasKey(key) ? t(key) : statName(id)}</span><span className="mono gold">{['precision', 'ins.a', 'ins.capRatio', 'amp.efficiency'].includes(id) ? fmtPct(effective) : fmt(effective, nf)}</span></summary>
        <p className="an-bonus-note"><GlossaryText>{t(trial ? 'studio.bonuses.conditions.trial' : id.startsWith('ins.') && !ctx.ins ? 'studio.bonuses.ins.reserve' : 'studio.bonuses.conditions.help')}</GlossaryText></p>
        {id === 'precision' && !trial && effective < result.value && <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.precisionBest', { v: fmtPct(game.state.life.precisionBest) })}</GlossaryText></p>}
        {id === 'capacity' && a.ins && a.ins.capacityMul !== 1 && <div className="an-bonus-sources"><div><span>{t('studio.bonuses.insCapacity')}</span><span className="mono">{fmtMul(a.ins.capacityMul, nf)}</span></div></div>}
        <Sources parts={result.parts} />
      </details>
    })}
    </details>
    {!trial && <InstanceBonuses />}
    <div className="eyebrow an-eyebrow">{t('studio.bonuses.production')}</div>
    {stats.filter(isRelevant).map(renderStat)}
    <details className="an-bonus-section">
      <summary className="eyebrow an-eyebrow">{t('studio.bonuses.other')}</summary>
      {stats.filter(id => !isRelevant(id)).map(renderStat)}
    </details>
    <details className="an-bonus-section" open>
      <summary className="eyebrow an-eyebrow">{t('studio.bonuses.final')}</summary>
      <p className="an-bonus-note"><GlossaryText>{t(trial ? 'studio.bonuses.final.trial' : 'studio.bonuses.final.help')}</GlossaryText></p>
      {a.lines.filter(l => l.active).map(l => {
        const rule = R.rules.get(l.rule)
        if (!rule || !rule.params) return null
        const params = ruleParams(rule, ctx)
        return <details className="an-bonus" key={l.rule}>
          <summary><span>{t(rule.nameKey)}</span></summary>
          <p className="an-bonus-note"><GlossaryText>{ruleDesc(rule, a.kind, ctx)}</GlossaryText></p>
          <div className="an-bonus-sources">{Object.entries(params).map(([key, value]) => <div key={key}><span>{t(key === 'v' && t(rule.descKey).includes('{v}%') ? 'studio.parameter.percent' : `studio.parameter.${key}`)}</span><span className="mono">{fmt(value, nf)}</span></div>)}</div>
        </details>
      })}
    </details>
    {tunes.length > 0 && <>
      <div className="eyebrow an-eyebrow">{t('studio.bonuses.tunings')}</div>
      {[...new Set(tunes.map(m => m.stat))].sort().map(id => <details className="an-bonus" key={id}>
        <summary><span>{statName(id) === id ? t('studio.bonuses.parameter') : statName(id)} · {t(hasKey(`studio.parameter.${id.split('.').at(-1)}`) ? `studio.parameter.${id.split('.').at(-1)}` : 'studio.bonuses.parameter')}</span></summary>
        <Sources parts={tunes.filter(m => m.stat === id).map(m => ({ ...m, value: modValue(m).toNumber(), d: modValue(m) }))} />
      </details>)}
    </>}
    <div className="eyebrow an-eyebrow">{t('studio.bonuses.gates')}</div>
    <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.gates.help', { tier })}</GlossaryText></p>
    {gates.map(({ rule, locked, active }) => <details className={`an-bonus ${locked ? 'locked' : ''}`} key={rule.id}>
      <summary><span>{t(rule.nameKey)}</span><span className={`an-bonus-state ${locked ? 'ley' : active && !pending ? 'gold' : 'dim'}`}>{t(locked ? 'studio.bonuses.locked' : active && !pending ? 'studio.bonuses.active' : 'studio.bonuses.ready', { tier: rule.tier! })}</span></summary>
      <p className="an-bonus-note"><GlossaryText>{ruleDesc(rule, a.kind, ctx)}</GlossaryText></p>
      <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.require', { name: R.wardTiers.all().find(w => w.tier === rule.tier)?.nameKey ?? `ward.${rule.tier}` })}</GlossaryText></p>
      <button className="btn sm" onClick={() => focusCodex(rule.id)}>{t('studio.bonuses.codex')}</button>
    </details>)}
    <details className="an-bonus-section">
    <summary className="eyebrow an-eyebrow">{t('studio.bonuses.future')}</summary>
    {futureStars.length ? futureStars.map(star => <details className="an-bonus" key={star.id}>
      <summary><span>{t(star.nameKey)}</span><span className="an-bonus-state ley">{t('studio.bonuses.unpurchased')}</span></summary>
      <p className="an-bonus-note"><GlossaryText>{t(star.descKey)}</GlossaryText></p>
      <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.star.cost', { cost: fmt(star.cost, nf), currency: `res.${game.starCurrency(star.id)}` })}</GlossaryText></p>
      <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.star.sky', { sky: `stars.sky.${star.sky ?? 'I'}` })}</GlossaryText></p>
      {(star.tier ?? 1) > 1 && <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.require', { name: `ward.${star.tier}` })}</GlossaryText></p>}
      {star.requires.length > 0 && <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.star.requires', { names: star.requires.map(id => t(R.stars.must(id).nameKey)).join(listSeparator()) })}</GlossaryText></p>}
    </details>) : <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.future.done')}</GlossaryText></p>}
    </details>
  </div>
}

/** Saved instances can have different positions and slot eligibility from the editor draft. */
export function InstanceBonuses() {
  useLocale()
  const designId = useStudio(s => s.designId)
  const nf = useUI(s => s.settings.numberFormat)
  const nodes = game.state.blueprint.nodes.filter(n => n.type === 'sigil' && n.design === designId)
  const layout = nodes.length && game.leyOpen() ? game.ley() : undefined
  const leyParts = useMemo(() => layout ? R.leyRules.all().map(rule => ({ rule, mul: rule.evaluate(layout.model, game.leyCtx()) })) : [], [layout])
  const named = layout?.named.map(id => R.leyNamed.must(id)).sort((a, b) => b.bonus - a.bonus)[0]
  if (!nodes.length) return null
  const active = game.activeSigilNodes()
  return <details className="an-bonus-section" open>
    <summary className="eyebrow an-eyebrow">{t('studio.bonuses.instances')}</summary>
    <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.instances.help')}</GlossaryText></p>
    {nodes.map((node, i) => {
      const env = game.nodeEnv(node), a = env.analysis
      if (!a) return null
      const amp = a.kind === 'amplifier'
      const eligible = !amp || game.stats.get('ley.lens') >= 1
      const ley = layout && eligible ? layout.mul[node.id] ?? 1 : 1
      const alias = layout?.model.aliases.get(node.id) ?? node.id
      return <details className="an-bonus" key={node.id}>
        <summary><span>{t('studio.bonuses.instance', { n: i + 1 })}</span><span className={active.has(node.id) ? 'gold' : 'dim'}>{t(active.has(node.id) ? 'studio.bonuses.instance.active' : 'studio.bonuses.instance.inactive')}</span></summary>
        <div className="an-bonus-sources">
          <div><span>{t(amp ? 'studio.bonuses.leyLens' : 'studio.bonuses.ley')}</span><span className="mono">{fmtMul(ley, nf)}</span></div>
          {eligible && leyParts.filter(p => (p.mul[alias] ?? 1) > 1).map(p => <div key={p.rule.id}><span>{t(p.rule.nameKey)}</span><span className="mono">+{fmtPct(p.mul[alias] - 1)}</span></div>)}
          {eligible && (layout?.spellcraft.bonus[node.id] ?? 0) > 0 && <div><span>{t('ley.spellcraft.title')}</span><span className="mono">+{fmtPct(layout!.spellcraft.bonus[node.id])}</span></div>}
          {eligible && named && named.bonus > 1 && <div><span>{t(named.nameKey)}</span><span className="mono">{fmtMul(named.bonus, nf)}</span></div>}
          {amp && <div><span>{t('studio.amp.m')}</span><span className="mono">{fmtMul(a.m, nf)}</span></div>}
          {amp && <div><span>{t('studio.amp.T')}</span><span className="mono">{fmt(amplifierCapacity(env), nf)}/s</span></div>}
          {amp && (a.economy?.paint?.amplifier?.follow ?? 0) > 0 && <div><span>{t('coating.ampFollow')}</span><span className="mono">+{((a.economy?.paint?.amplifier?.follow ?? 0)*100).toFixed(2)}%</span></div>}
        </div>
        {!amp && <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.ley.help')}</GlossaryText></p>}
        {layout && eligible && <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.ley.sum')}</GlossaryText></p>}
        {!active.has(node.id) && <p className="an-bonus-note"><GlossaryText>{t('studio.bonuses.instance.inactive.help')}</GlossaryText></p>}
      </details>
    })}
  </details>
}
