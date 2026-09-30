import { useEffect } from 'react'
import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import { t } from '../../i18n'
import { game, onGameReplaced } from '../runtime'
import { useUI } from '../store'
import { Icon } from '../kit/Icon'
import { sfx } from '../audio/sfx'
import { ruleParams } from '../kit/ruleText'

/** Subscribes to game events and turns milestones into quiet notifications. */
export function useGameToasts(): void {
  useEffect(() => {
    let offs: (() => void)[] = []
    const bind = () => {
      offs.forEach(f => f())
      const ui = () => useUI.getState()
      offs = [
        game.bus.on('rule:mastered', ({ rule, via }) => {
          if (via !== 'explore') return
          const r = R.rules.get(rule)
          ui().toast({ tone: 'gold', titleKey: 'toast.discovered', bodyKey: r?.descKey, params: { name: r?.nameKey ?? rule, ...(r ? ruleParams(r) : {}) }, ttl: 7000, action: { labelKey: 'toast.view', run: () => ui().focusCodex(rule) } })
          sfx('discover')
        }),
        game.bus.on('technique:learned', ({ id }) => {
          const d = R.techniques.get(id)
          ui().toast({ tone: 'ley', titleKey: 'toast.technique', bodyKey: d?.descKey, params: { name: d?.nameKey ?? id }, ttl: 7000 })
          sfx('discover')
        }),
        game.bus.on('named:found', ({ id }) => {
          const n = R.named.get(id)
          ui().toast({ tone: 'gold', titleKey: 'toast.named', bodyKey: n?.bonusKey, params: { name: n?.nameKey ?? id }, ttl: 8000 })
          sfx('star')
        }),
        game.bus.on('unlock', ({ what }) => {
          ui().toast({ tone: 'ley', titleKey: `toast.unlock.${what}`, bodyKey: `toast.unlock.${what}.body`, action: { labelKey: 'toast.view', run: () => ui().setView('blueprint') } })
          sfx('discover')
        }),
        game.bus.on('ending', () => { sfx('star'); ui().setModal({ kind: 'ending' }) }),
        game.bus.on('ley:named', ({ id }) => {
          const n = R.leyNamed.get(id as string)
          ui().toast({ tone: 'gold', titleKey: 'toast.ley.named', bodyKey: 'toast.ley.named.body', params: { name: n ? t(n.nameKey) : String(id), m: n ? `×${n.bonus}` : '' }, ttl: 8000 })
          sfx('star')
        }),
        game.bus.on('trial:record', ({ id, score }) => {
          const d = R.trials.get(id)
          ui().toast({ tone: 'gold', titleKey: 'toast.trial', params: { name: d ? t(d.nameKey) : id, p: score >= 100 ? score.toFixed(0) : score.toFixed(2) } })
        }),
        game.bus.on('ward:advance', ({ tier }) => {
          ui().toast({ tone: 'gold', titleKey: 'toast.ward', bodyKey: `toast.ward.body.${tier}`, params: { name: t(`ward.${tier}`) }, ttl: 9000, action: { labelKey: 'toast.view', run: () => ui().setView('stars') } })
          sfx('star')
        }),
        game.bus.on('ascend', ({ gain }) => {
          ui().toast({ tone: 'gold', titleKey: 'toast.ascend', params: { n: fmt(gain, ui().settings.numberFormat) } })
        }),
        game.bus.on('reforge', ({ gain }) => {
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
  const toasts = useUI(s => s.toasts)
  const dismiss = useUI(s => s.dismiss)
  return (
    <div className="toasts">
      {toasts.map(x => (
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
