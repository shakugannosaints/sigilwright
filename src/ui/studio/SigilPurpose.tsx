import type { SigilAnalysis } from '../../core/sigil/types'
import { withPurpose } from '../../core/sigil/ops'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange } from '../store'
import { useStudio } from './studioStore'

/** The type label is the control; instructions live in the processing Wiki. */
export function SigilPurpose({ kind, switchable = false, pending = false }: { kind: SigilAnalysis['kind']; switchable?: boolean; pending?: boolean }) {
  useLocale(); useGameChange()
  const doc = useStudio(s => s.doc), trial = useStudio(s => s.trial)
  const className = `chip ${kind === 'amplifier' ? 'ley' : 'gold'}`
  if (pending || !switchable || kind === 'generator' || trial || !game.hasResearch('r.ink.processing') || !doc.shapes.length)
    return <span className={className}>{t(`studio.kind.${kind}`)}</span>
  const next = kind === 'processing' ? 'amplifier' : 'processing'
  return <button type="button" className={`${className} sigil-purpose`} disabled={pending} data-sigil-purpose={kind}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() }}
    aria-label={t('studio.purpose.switch', { kind: t(`studio.kind.${next}`) })} onClick={() => {
      const s = useStudio.getState()
      s.set({ processingRecipe: undefined, focusShapes: undefined })
      s.commit(withPurpose(s.doc, next))
    }}>{t(`studio.kind.${kind}`)}<span aria-hidden="true">⇄</span></button>
}
