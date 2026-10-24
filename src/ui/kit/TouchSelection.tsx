import { t, useLocale } from '../../i18n'
import { useDevice } from './device'

/** Touch alternatives to modifier keys; state belongs to the current editor. */
export function TouchSelection({ enabled, onToggle, onAll, onClear, count }: {
  enabled: boolean; onToggle: () => void; onAll: () => void; onClear: () => void; count: number
}) {
  useLocale()
  const touch = useDevice(d => d.touch)
  if (!touch) return null
  return <div className="touch-selection" role="group" aria-label={t('touch.selection')} data-longpress="off">
    <button className={`btn ghost ${enabled ? 'on' : ''}`} aria-pressed={enabled} onClick={onToggle}>{t('touch.multi')}{count > 0 && ` ${count}`}</button>
    {enabled && <>
      <button className="btn ghost" onClick={onAll}>{t('touch.all')}</button>
      <button className="btn ghost" disabled={!count} onClick={onClear}>{t('touch.clear')}</button>
    </>}
  </div>
}
