import { Tip } from '../kit/Tip'
import { useId, useRef, useState } from 'react'
import { t, useLocale, type Locale } from '../../i18n'
import { changeLanguage, useUI } from '../store'
import { desktop } from '../desktop'
import { Icon } from '../kit/Icon'
import { useDismiss } from '../kit/useDismiss'
import { languages } from '../../i18n/locales'

const options = Object.keys(languages) as Locale[]

export function LanguagePicker({showLabel=false}:{showLabel?:boolean}={}) {
  const locale = useLocale()
  const steam = desktop?.steamLocale
  const automatic = useUI(s => !!steam && s.settings.followSteamLanguage === true)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const dismiss = useDismiss(open, () => setOpen(false), null)
  const choose = async (value: Locale, followSteam = false) => {
    setLoading(true); setError(false)
    try {
      await changeLanguage(value, followSteam)
      setOpen(false); trigger.current?.focus()
    } catch {
      setError(true)
    } finally { setLoading(false) }
  }
  return <div className="language-picker" {...dismiss} onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); trigger.current?.focus() }
  }}>
    <Tip content={t('settings.language')}>
      <button ref={trigger} type="button" className="btn ghost icon language-toggle"
        aria-label={t('settings.language')}
        aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(v => !v)}><Icon name="globe" size={18} />{showLabel && <span lang={locale}>{languages[locale].name}</span>}</button>
    </Tip>
    {open && <div id={id} className="language-menu panel" role="group" aria-label={t('settings.language')} aria-busy={loading}>
      {steam && <button type="button" data-steam="" disabled={loading}
        className={`language-option ${automatic ? 'on' : ''}`} aria-pressed={automatic}
        onClick={() => { void choose(steam, true) }}><span>{t('settings.followSteamLanguage')}</span>{automatic && <Icon name="check" size={14} />}</button>}
      {options.map(value => {
        const selected = !automatic && locale === value
        return <button key={value} type="button" disabled={loading}
          lang={value} className={`language-option ${selected ? 'on' : ''}`} aria-pressed={selected}
          onClick={() => { void choose(value) }}><span>{languages[value].name}</span>{selected && <Icon name="check" size={14} />}</button>
      })}
      {error && <p role="alert">{languages[locale].loadError}</p>}
    </div>}
  </div>
}
