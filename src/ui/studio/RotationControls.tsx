import { t, useLocale } from '../../i18n'
import { runEditAction } from './actions'
import { useEditorState } from './studioStore'

/** The same confirmations are available to touch users and keyboard users. */
export function RotationControls() {
  useLocale()
  const s = useEditorState()
  return <div className="rotation-controls panel" data-rotation-phase={s.rotationPhase}>
    <div>{t(`studio.rotation.${s.rotationPhase}`)}</div>
    {s.rotationPhase === 'select' ? <>
      <small>{t('studio.selection.modes')}</small>
      <button disabled={!s.selection.length} onClick={s.confirmRotation}>{t('studio.rotation.confirmSelection')}</button>
    </> : s.rotationPhase === 'center' ? <>
      <button disabled={!s.rotationCandidate} onClick={s.confirmRotation}>{t('studio.rotation.confirmCenter')}</button>
      <button onClick={s.backRotation}>{t('studio.rotation.back')}</button>
    </> : <>
      <div className="rotation-steps">
        <button aria-label={t('keys.s.turnLeft')} onClick={() => runEditAction('turnLeft')}>↺ 15°</button>
        <button aria-label={t('keys.s.turnRight')} onClick={() => runEditAction('turnRight')}>↻ 15°</button>
        <button onClick={s.backRotation}>{t('studio.rotation.reselect')}</button>
      </div>
      <details>
        <summary>{t('studio.rotation.custom')}</summary>
        <button onClick={s.chooseRotationCenter}>{t('studio.rotation.choose')}</button>
        <button onClick={s.resetRotationCenter}>{t('studio.rotation.default')}</button>
      </details>
    </>}
  </div>
}
