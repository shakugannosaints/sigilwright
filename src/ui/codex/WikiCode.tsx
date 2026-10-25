import { useRef, useState } from 'react'
import { t } from '../../i18n'

/** Mounted only inside a confirmed example. Clipboard denial keeps a selectable source. */
export function WikiCode({ value, title }: { value: string; title?: string }) {
  const [notice, setNotice] = useState<'copied' | 'copyError'>(), source = useRef<HTMLPreElement>(null)
  return <div className="wiki-code">
    <div className="wiki-code-bar"><span className="mono">{title ?? t('wiki.ui.code')}</span>
      <button type="button" className="btn ghost sm" onClick={async () => {
        try { await navigator.clipboard.writeText(value); setNotice('copied') }
        catch {
          setNotice('copyError')
          if (source.current) {
            source.current.focus({ preventScroll: true })
            const range = document.createRange(); range.selectNodeContents(source.current)
            const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range)
          }
        }
      }}>{t('wiki.ui.copy')}</button></div>
    <pre tabIndex={0} ref={source}><code>{value}</code></pre>
    {notice && <span className="wiki-copy-status" role="status">{t(`wiki.ui.${notice}`)}</span>}
  </div>
}
