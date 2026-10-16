import { useEffect } from 'react'
import { R } from '../../core/registry'
import { fmt, fmtMul, fmtQuality } from '../../core/math/format'
import { listSeparator, t, useLocale } from '../../i18n'
import { curioGrantText, curioRewardSummary } from '../curio'
import { game, onGameReplaced,saveNow } from '../runtime'
import { useUI } from '../store'
import { Icon } from '../kit/Icon'
import { sfx } from '../audio/sfx'
import { ruleParams } from '../kit/ruleText'

/** Subscribes to game events and turns milestones into quiet notifications. */
export function useGameToasts(): void {
  const nonce=useUI(s=>s.gameNonce)
  useEffect(()=>{if(game.state.flags['dimension.migrated']&&!game.state.flags['dimension.notice']){game.state.flags['dimension.notice']=1;useUI.getState().toast({tone:'plain',titleKey:'dimension.migration.title',bodyKey:'dimension.migration.body'});saveNow()}},[nonce])
  useEffect(() => {
    let offs: (() => void)[] = []
    const bind = () => {
      offs.forEach(f => f())
      const ui = () => useUI.getState()
      // Discoveries from one analysis arrive back to back; collect them into a single card.
      let batch: string[] = []
      let flushT = 0
      const flush = () => {
        const ids = batch; batch = []; flushT = 0
        if (!ids.length) return
        if (ids.length === 1) {
          const r = R.rules.get(ids[0])
          ui().toast({ tone: 'gold', titleKey: 'toast.discovered', bodyKey: r?.descKey, params: { name: r?.nameKey ?? ids[0], ...(r ? ruleParams(r) : {}) }, ttl: 7000, action: { labelKey: 'toast.view', run: () => ui().focusCodex(ids[0]) } })
        } else {
          const names = ids.map(id => t(R.rules.get(id)?.nameKey ?? id)).join(listSeparator())
          ui().toast({ tone: 'gold', titleKey: 'toast.discovered', bodyKey: 'toast.discovered.multi', params: { name: names, n: ids.length }, ttl: 8000, action: { labelKey: 'toast.view', run: () => ui().focusCodex(ids[0]) } })
        }
        sfx('discover')
      }
      offs = [
        () => { window.clearTimeout(flushT); batch = [] },
        game.bus.on('rule:mastered', ({ rule, via }) => {
          if (via !== 'explore') return
          batch.push(rule)
          if (!flushT) flushT = window.setTimeout(flush, 60)
        }),
        game.bus.on('research:discovered', ({ research, rule }) => {
          ui().toast({ tone: 'ley', titleKey: 'toast.research.discovered', bodyKey: 'toast.research.discovered.body',
            params: { rule: R.rules.get(rule)?.nameKey ?? rule, research: R.research.get(research)?.nameKey ?? research }, ttl: 8000,
            action: { labelKey: 'toast.view', run: () => ui().focusCodex(research) } })
          sfx('discover')
        }),
        game.bus.on('technique:learned', ({ id }) => {
          const d = R.techniques.get(id)
          ui().toast({ tone: 'ley', titleKey: 'toast.technique', bodyKey: d?.descKey, params: { name: d?.nameKey ?? id }, ttl: 7000 })
          sfx('discover')
        }),
        game.bus.on('named:discovered', ({ id, ley }) => {
          const entry = ley ? R.leyNamed.get(id) : R.named.get(id)
          ui().toast({ tone: 'ley', titleKey: 'named.discovery.toast', bodyKey: 'named.discovery.toast.body', params: { name: entry?.nameKey ?? id }, ttl: 8000,
            action: { labelKey: 'toast.view', run: () => ui().focusCodex(ley ? `ley:${id}` : id) } })
          sfx('discover')
        }),
        game.bus.on('named:found', ({ id, reward }) => {
          const n = R.named.get(id)
          if (n?.minor) ui().toast({ tone: 'gold', titleKey: 'toast.curio', bodyKey: 'toast.curio.body', params: { name: n.nameKey, r: reward ? curioGrantText(reward) : curioRewardSummary(n.minor.reward) }, ttl: 8000, action: { labelKey: 'toast.view', run: () => ui().focusCodex(n.id) } })
          else ui().toast({ tone: 'gold', titleKey: 'toast.named', bodyKey: n?.bonusKey, params: { name: n?.nameKey ?? id }, ttl: 8000 })
          sfx('star')
        }),
        game.bus.on('unlock', ({ what }) => {
          ui().toast({ tone: 'ley', titleKey: `toast.unlock.${what}`, bodyKey: `toast.unlock.${what}.body`, action: { labelKey: 'toast.view', run: () => ui().setView('blueprint') } })
          sfx('discover')
        }),
        game.bus.on('dimension:ending',()=>{sfx('star');ui().setModal({kind:'world-ending'})}),
        game.bus.on('ending', () => { sfx('star'); ui().setModal({ kind: 'ending' }) }),
        game.bus.on('ley:named', ({ id, reward }) => {
          const n = R.leyNamed.get(id as string)
          if (n?.minor) ui().toast({ tone: 'gold', titleKey: 'toast.curio', bodyKey: 'toast.curio.body', params: { name: t(n.nameKey), r: reward ? curioGrantText(reward) : curioRewardSummary(n.minor.reward) }, ttl: 8000 })
          else ui().toast({ tone: 'gold', titleKey: 'toast.ley.named', bodyKey: 'toast.ley.named.body', params: { name: n ? t(n.nameKey) : String(id), m: n ? fmtMul(n.bonus) : '' }, ttl: 8000 })
          sfx('star')
        }),
        game.bus.on('trial:record', ({ id, score }) => {
          const d = R.trials.get(id)
          ui().toast({ tone: 'gold', titleKey: d?.processing ? 'toast.trial.processing' : 'toast.trial', params: { name: d ? t(d.nameKey) : id, p: fmtQuality(score) } })
        }),
        game.bus.on('ward:advance', ({ tier }) => {
          ui().toast({ tone: 'gold', titleKey: 'toast.ward', bodyKey: `toast.ward.body.${tier}`, params: { name: t(`ward.${tier}`) }, ttl: 9000, action: { labelKey: 'toast.view', run: () => ui().setView('stars') } })
          sfx('star')
          window.dispatchEvent(new CustomEvent('sw:ward', { detail: tier }))
        }),
        game.bus.on('ascend', ({ gain }) => {
          if (game.state.life.ascensions > 1) return
          ui().toast({ tone: 'gold', titleKey: 'toast.ascend', params: { n: fmt(gain, ui().settings.numberFormat) } })
        }),
        game.bus.on('reforge', ({ gain }) => {
          if (game.state.life.reforges > 1) return
          ui().toast({ tone: 'gold', titleKey: 'toast.reforge', params: { n: fmt(gain, ui().settings.numberFormat) } })
        }),
      ]
    }
    bind()
    const off = onGameReplaced(bind)
    return () => { offs.forEach(f => f()); off() }
  }, [])
}

export function Toasts() {
  useLocale()
  const toasts = useUI(s => s.toasts)
  const recovering = useUI(s => s.modal?.kind === 'save-recovery')
  const dismiss = useUI(s => s.dismiss)
  return (
    <div className="toasts">
      {toasts.filter(x => !recovering || x.titleKey !== 'settings.slots.storage').map(x => (
        <div key={x.id} className={`toast panel ${x.tone}`}>
          <div className="toast-main">
            <div className="toast-title serif">{t(x.titleKey, x.params)}</div>
            {x.bodyKey && <div className="toast-body">{t(x.bodyKey, x.params)}</div>}
          </div>
          {x.action && <button className="btn sm ghost" onClick={() => { x.action!.run(); dismiss(x.id) }}>{t(x.action.labelKey)}</button>}
          <button className="toast-x" aria-label={t('common.close')} onClick={() => dismiss(x.id)}><Icon name="close" size={12} /></button>
        </div>
      ))}
    </div>
  )
}
