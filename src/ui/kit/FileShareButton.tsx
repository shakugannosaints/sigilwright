import { useMemo, useState } from 'react'
import { t, useLocale } from '../../i18n'
import { useDevice } from './device'
import { Icon } from './Icon'

/** Render after preparation so the next tap retains native sharing activation. */
export function FileShareButton({ blob, filename }: { blob?: Blob; filename: string }) {
  useLocale()
  const touch = useDevice(d => d.touch)
  const [failed, setFailed] = useState(false), [busy, setBusy] = useState(false)
  const file = useMemo(() => blob && typeof File !== 'undefined' ? new File([blob], filename, { type: blob.type }) : undefined, [blob, filename])
  let supported = false
  try { supported = touch && !!file && !!navigator.canShare?.({ files: [file] }) } catch { /* Download stays available. */ }
  if (!file || !supported) return null
  return <>
    <button className="btn" disabled={busy} onClick={() => {
      setFailed(false); setBusy(true)
      void navigator.share({ files: [file] }).catch(error => { if (error?.name !== 'AbortError') setFailed(true) }).finally(() => setBusy(false))
    }}><Icon name="share" size={16} />{t('touch.file.share')}</button>
    {failed && <span role="alert" className="warn">{t('touch.file.failed')}</span>}
  </>
}

/** Clipboard denial leaves the source selected for the system's Copy action. */
export async function copyText(text: string, field?: HTMLTextAreaElement | null): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true }
  catch { if (field) { field.value = text; field.focus(); field.select() }; return false }
}
