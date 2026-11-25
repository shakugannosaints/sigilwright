import { Tip } from '../kit/Tip'
import { useId, useRef, useState } from 'react'
import { t, useLocale, type Locale } from '../../i18n'
import { useUI } from '../store'
import { Icon } from '../kit/Icon'
import { useDismiss } from '../kit/useDismiss'

const languages: { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' },
]

export function LanguagePicker({showLabel=false}:{showLabel?:boolean}={}) {
  const locale = useLocale()
  const setSettings = useUI(s => s.setSettings)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const dismiss = useDismiss(open, () => setOpen(false), null)
  return <div className="language-picker" {...dismiss} onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); trigger.current?.focus() }
  }}>
    <Tip content={t('settings.language')}>
      <button ref={trigger} type="button" className="btn ghost icon language-toggle"
        aria-label={t('settings.language')}
        aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(v => !v)}><Icon name="globe" size={18} />{showLabel && <span>{locale==='en-US'?'English':'简体中文'}</span>}</button>
    </Tip>
    {open && <div id={id} className="language-menu panel" role="group" aria-label={t('settings.language')}>
      {languages.map(language => <button key={language.value} type="button"
        lang={language.value} className={`language-option ${locale === language.value ? 'on' : ''}`}
        aria-pressed={locale === language.value} onClick={() => {
          setSettings({ locale: language.value }); setOpen(false); trigger.current?.focus()
        }}><span>{language.label}</span>{locale === language.value && <Icon name="check" size={14} />}</button>)}
    </div>}
  </div>
}
