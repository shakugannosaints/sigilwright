import { t, useLocale } from '../../i18n'
import { CALCULATION_TERMS, calculationText } from '../kit/calculations'
import { GlossaryText } from '../kit/Tip'

/** Reference explanations share the live calculation text used by tooltips. */
export function Calculations() {
  useLocale()
  return <div className="cx-calculations-page">
    <header>
      <h1 className="serif">{t('codex.calculations')}</h1>
      <p className="dim">{t('codex.help.calculations')}</p>
    </header>
    <nav className="cx-calculations-index" aria-label={t('codex.calculations')}>
      {CALCULATION_TERMS.map(id => <a key={id} className="cx-jump" href={`#calculation-${id}`}>{t(`calculation.${id}`)}</a>)}
    </nav>
    {CALCULATION_TERMS.map(id => <article key={id} id={`calculation-${id}`} className="cx-calculation panel" tabIndex={-1}
      data-search-title={t(`calculation.${id}`)} data-search-text={calculationText(id)}>
      <h2 className="serif">{t(`calculation.${id}`)}</h2>
      <p className="calculation-text"><GlossaryText>{calculationText(id)}</GlossaryText></p>
    </article>)}
  </div>
}
