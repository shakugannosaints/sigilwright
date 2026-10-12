import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import { togglePin } from '../../core/economy/pin'
import { useShellDisplay } from '../shell/ShellDisplay'
import { fmtDuration, t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Icon } from '../kit/Icon'
import { ResGlyph } from '../shell/TopBar'
import { sfx } from '../audio/sfx'

/**
 * The research the player pinned, visible from every view: the tightest
 * resource, the estimated wait at current rates, and a way to act on it.
 */
export function PinPill() {
  useLocale()
  useTicker(2)
  useGameChange()
  const view = useUI(s => s.view)
  const nf = useUI(s => s.settings.numberFormat)
  const focusCodex = useUI(s => s.focusCodex)
  const setView = useUI(s => s.setView)
  const { display } = useShellDisplay()
  // The codex shows the pinned entry in its own detail panel.
  if (view === 'title' || view === 'codex') return null
  const info = display?.pin
  if (!info) return null
  const def = R.research.must(info.id)
  // Show the resource that takes longest (a resource with zero income comes first).
  const missing = info.rows.filter(r => r.gap.gt(0))
  const key = info.idle[0]
    ? missing.find(r => r.res === info.idle[0])
    : missing.sort((a, b) => b.gap.div(Decimal.max(1e-300, b.rate)).cmp(a.gap.div(Decimal.max(1e-300, a.rate))))[0]
  const open = () => { focusCodex(info.id); sfx('tap') }
  return (
    <div className={`pin-pill panel ${info.afford ? 'afford' : ''}`} role="status">
      <button className="pin-main" onClick={open} aria-label={t('pin.open')}>
        <Icon name="goal" size={14} className="pin-mark" />
        <span className="pin-label">{t('pin.label')}</span>
        <span className="pin-name serif">{t(def.nameKey)}</span>
        {info.afford ? (
          <span className="pin-state gold">{t('pin.ready')}</span>
        ) : !info.ready ? (
          <span className="pin-state">{t('pin.prereq')}</span>
        ) : key ? (
          <>
            <span className="pin-res mono"><ResGlyph id={key.res} size={12} />{fmt(key.have, nf)} / {fmt(key.need, nf)}</span>
            {info.eta !== null && <span className="pin-state mono">{t('pin.eta', { t: Number.isFinite(info.eta) ? fmtDuration(info.eta) : '∞' })}</span>}
          </>
        ) : null}
      </button>
      {info.ready && !info.afford && info.idle.length > 0 && (view === 'blueprint'
        ? <span className="pin-act idle">{t('pin.idle', { res: t(`res.${info.idle[0]}`) })}</span>
        : <button className="pin-act" onClick={() => { setView('blueprint'); sfx('tap') }}>
            {t('pin.idle', { res: t(`res.${info.idle[0]}`) })} · {t('pin.go')}<Icon name="chevronRight" size={12} />
          </button>)}
      <button className="pin-x" onClick={() => { togglePin(game, info.id); sfx('tap') }} aria-label={t('pin.clear')}><Icon name="close" size={11} /></button>
    </div>
  )
}
