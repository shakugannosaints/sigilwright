import { Tip } from '../kit/Tip'
import { useId, useRef, useState } from 'react'
import { t, useLocale, type Locale } from '../../i18n'
import { changeLanguage } from '../store'
import { Icon } from '../kit/Icon'
import { useDismiss } from '../kit/useDismiss'
import { languages } from '../../i18n/locales'

const options = Object.keys(languages) as Locale[]

export function LanguagePicker({showLabel=false}:{showLabel?:boolean}={}) {
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const dismiss = useDismiss(open, () => setOpen(false), null)
  const choose = async (value: Locale) => {
    setLoading(true); setError(false)
    try {
      await changeLanguage(value)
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
      {options.map(value => <button key={value} type="button" disabled={loading}
        lang={value} className={`language-option ${locale === value ? 'on' : ''}`} aria-pressed={locale === value}
        onClick={() => { void choose(value) }}><span>{languages[value].name}</span>{locale === value && <Icon name="check" size={14} />}</button>)}
      {error && <p role="alert">{languages[locale].loadError}</p>}
    </div>}
  </div>
}
