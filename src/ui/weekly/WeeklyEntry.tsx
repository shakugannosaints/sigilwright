import { useState } from 'react'
import { t, useLocale } from '../../i18n'
import { desktop } from '../desktop'
import { Icon } from '../kit/Icon'
import { Tip } from '../kit/Tip'
import { useUI } from '../store'

export function WeeklyEntry({ compact = false }: { compact?: boolean }) {
  useLocale()
  const [connecting, setConnecting] = useState(false)
  if (!desktop?.steam && !desktop?.reconnectSteam) return null

  const offline = !desktop.steam
  const label = t(connecting ? 'weekly.connecting' : offline ? 'weekly.offlineEntry' : 'weekly.title')
  async function enter() {
    if (desktop?.steam) {
      useUI.getState().setModal({ kind: 'weekly' })
      return
    }
    if (connecting || !desktop?.reconnectSteam) return
    setConnecting(true)
    try {
      const result = await desktop.reconnectSteam()
      if (result === 'switching') return
      if (result !== 'cancelled') useUI.getState().toast({
        tone: 'plain', titleKey: result === 'saveFailed' ? 'weekly.offlineSaveFailed' : 'weekly.stillOffline',
      })
    } catch {
      useUI.getState().toast({ tone: 'plain', titleKey: 'weekly.stillOffline' })
    }
    setConnecting(false)
  }
  const button = <button type="button" className={compact ? 'btn ghost icon' : undefined}
    aria-label={label} disabled={connecting} aria-busy={connecting} onClick={enter}>
    {compact ? <Icon name={offline ? 'lock' : 'trial'} /> : label}
  </button>
  return compact ? <Tip label={label} target={{ id: 'weekly', section: 'requirements' }}
    content={offline ? label : t('wiki.weekly.intro')}>{button}</Tip> : button
}
