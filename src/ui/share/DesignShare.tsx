import { Help } from '../kit/Tip'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DesignPackageError } from '../../core/save/designPackage'
import { t, useLocale } from '../../i18n'
import { renderAlbumArtwork } from '../album/artwork'
import { cachedBitmap, keepBitmap, type Bitmap } from '../sigil/bitmap'
import { downloadBlob, downloadText } from '../kit/download'
import { FileShareButton, copyText } from '../kit/FileShareButton'
import { Icon } from '../kit/Icon'
import { game, onGameReplaced } from '../runtime'
import { useUI } from '../store'
import { exportShareCode, exportSharePng, exportShareSvg, shareColors, shareFilename } from './export'
import { SHARE_PALETTES, shareSize, shareStyle, SigilCard, type ShareStyle } from './presentation'
import { captureShare, type ShareSource, type ShareTarget } from './source'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'
import './share.css'

type Format = 'png' | 'svg' | 'code'
const explain = (error: unknown) => error instanceof DesignPackageError ? t(`share.error.${error.reason}`, { name: error.designName }) : t('share.media.failed')

export function DesignShare({ target }: { target: ShareTarget }) {
  const [captured] = useState<{ source?: ShareSource; error?: string }>(() => {
    try { return { source: captureShare(game.state, target) } } catch (error) { return { error: explain(error) } }
  })
  useEffect(() => { const off = onGameReplaced(() => useUI.getState().setModal(null)); return () => { off() } }, [])
  return captured.source ? <ShareContents source={captured.source} /> : <p className="warn" role="alert">{captured.error}</p>
}

function ShareContents({ source }: { source: ShareSource }) {
  useLocale()
  const [format, setFormat] = useState<Format>('png'), [style, setStyle] = useState(() => shareStyle(source.name))
  const [rendered, setRendered] = useState<{ key: string; bitmap: Bitmap }>(), [artError, setArtError] = useState<string>()
  const [code, setCode] = useState(''), [codeError, setCodeError] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false), [copied, setCopied] = useState(false), [error, setError] = useState('')
  const codeField = useRef<HTMLTextAreaElement>(null)
  const [prepared, setPrepared] = useState<{ blob: Blob; name: string }>()
  const job = useRef<AbortController | undefined>(undefined)
  const size = shareSize(style), c = SHARE_PALETTES[style.palette]
  const colors = useMemo(() => shareColors(style), [style.palette])
  const previews = useSigilPreviews()
  const art = useMemo(() => previews && format !== 'code' ? source.art : undefined, [previews, format === 'code', source])
  const artKey = art ? JSON.stringify(['share', art.identity, size.art, [...colors]]) : 'preview-disabled'
  const bitmap = cachedBitmap(artKey) ?? (rendered?.key === artKey ? rendered.bitmap : undefined)
  const patch = (value: Partial<ShareStyle>) => { setPrepared(undefined); setStyle(s => ({ ...s, ...value })); setCopied(false); setError('') }
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (!art) return
    setArtError(undefined)
    const ready = cachedBitmap(artKey)
    if (ready) { setRendered({ key: artKey, bitmap: ready }); return }
    const abort = new AbortController()
    const timer = setTimeout(() => {
      void renderAlbumArtwork(art!, size.art, colors, abort.signal).then(bitmap => {
        if (!abort.signal.aborted) { keepBitmap(artKey, bitmap); setRendered({ key: artKey, bitmap }) }
      }).catch(error => { if (!abort.signal.aborted) { console.warn('[share] artwork', error); setArtError(artKey) } })
    }, 60)
    return () => { clearTimeout(timer); abort.abort() }
  }, [art, artKey, retry])
  useEffect(() => {
    if (format !== 'code' || code) return
    const abort = new AbortController(); setCodeError('')
    void exportShareCode(source.bundle, abort.signal).then(code => { if (!abort.signal.aborted) setCode(code) })
      .catch(error => { if (!abort.signal.aborted) { console.warn('[share] code', error); setCodeError(explain(error)) } })
    return () => abort.abort()
  }, [format === 'code', source, code, retry])
  const save = async (copyImage = false) => {
    if (job.current || format === 'code') return
    const abort = new AbortController(); job.current = abort
    setBusy(true); setCopied(false); setError('')
    try {
      const pending = format === 'svg' ? exportShareSvg(source, style, abort.signal) : (async () => {
        const image = bitmap ?? await renderAlbumArtwork(source.art, size.art, colors, abort.signal)
        return exportSharePng(source, style, image, abort.signal)
      })()
      if (copyImage) {
        // Keep the clipboard call in the original click's user activation.
        void pending.catch(() => undefined)
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pending })])
        if (!abort.signal.aborted) setCopied(true)
      } else {
        const blob = await pending
        if (!abort.signal.aborted) { const name = shareFilename(source, style, format); setPrepared({ blob, name }); downloadBlob(blob, name) }
      }
    } catch (error) {
      if (!abort.signal.aborted) { console.warn('[share] export', error); setError(t(copyImage ? 'share.image.copy.failed' : 'share.media.failed')) }
    } finally {
      if (job.current === abort && !abort.signal.aborted) { job.current = undefined; setBusy(false) }
      abort.abort()
    }
  }
  const copyCode = async () => {
    setError('')
    const ok = await copyText(code, codeField.current)
    if (ok) setCopied(true); else setError(t('share.copy.failed'))
  }
  const canCopyImage = typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && !!navigator.clipboard?.write
  const drawing = previews && !bitmap && artError !== artKey
  return <div className="sigil-share">
    <div className="share-formats" role="group" aria-label={t('share.format')}>
      {(['png', 'svg', 'code'] as const).map(f => <button key={f} className={`btn ${format === f ? 'gold' : 'ghost'}`} aria-pressed={format === f}
        disabled={busy} onClick={() => { setFormat(f); setCopied(false); setError('') }}>{t(`share.format.${f}`)}</button>)}
    </div>
    <div className="share-description an-eyebrow-row">{t(`share.format.${format}`)}<Help title={t(`share.format.${format}`)} article="sharing" section={format === 'code' ? 'share.code.help' : 'share.media.help'}>{t(format === 'code' ? 'share.code.help' : 'share.media.help')}</Help></div>
    {format === 'code' ? <div className="share-code-body">
      <p className="serif">{source.name}</p>
      <p className="dim">{t('share.design.count', { n: source.bundle.designs.length - 1 })}</p>
      {source.recognition && <Help title={t('album.title')} article="sharing" section="share.album.code.help">{t('share.album.code.help')}</Help>}
      <textarea ref={codeField} className="field code" aria-label={t('share.code')} readOnly value={code} placeholder={t(codeError ? 'share.media.failed' : 'share.code.preparing')} onFocus={e => e.target.select()} aria-busy={!code && !codeError} />
      {codeError && <p className="warn" role="alert">{codeError}</p>}
      <div className="modal-acts">
        {codeError && <button className="btn" onClick={() => setRetry(n => n + 1)}>{t('analysis.retry')}</button>}
        {/* eslint-disable-next-line no-control-regex -- Strip filename control characters from player-authored names. */}
        <button className="btn" disabled={!code} onClick={() => downloadText(code, `Sigilwright-${source.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) || t('node.sigil')}.txt`)}><Icon name="export" size={14} />{t('share.export.file')}</button>
        <FileShareButton blob={code ? new Blob([code], { type: 'text/plain' }) : undefined} filename="Sigilwright-design.txt" />
        <button className="btn primary" disabled={!code} onClick={() => void copyCode()}><Icon name={copied ? 'check' : 'copy'} size={14} />{t(copied ? 'share.copied' : 'share.copy')}</button>
      </div>
    </div> : <div className="share-media-layout">
      <div className="share-preview" style={{ background: style.layout === 'art' && style.transparent ? undefined : c.background }} aria-busy={drawing}>
        {!previews ? <PreviewPlaceholder size={256}/> : bitmap ? style.layout === 'card'
          ? <SigilCard source={source} style={style} artwork={<image x="48" y="180" width="654" height="654" href={bitmap.href} />} />
          : <img src={bitmap.href} alt={source.name} />
          : <div className="share-paint-status" role="status"><Icon name="album" size={32} /><span>{t(artError === artKey ? 'share.media.failed' : 'share.media.preparing')}</span>
            {artError === artKey && <button className="btn sm" onClick={() => setRetry(n => n + 1)}>{t('analysis.retry')}</button>}
          </div>}
      </div>
      <div className="share-options">
        <fieldset disabled={busy}>
          <legend>{t('share.layout')}</legend>
          <div className="share-layouts" role="group" aria-label={t('share.layout')}>
            <button className={`btn sm ${style.layout === 'art' ? 'gold' : ''}`} aria-pressed={style.layout === 'art'} onClick={() => patch({ layout: 'art' })}>{t('share.layout.art')}</button>
            <button className={`btn sm ${style.layout === 'card' ? 'gold' : ''}`} aria-pressed={style.layout === 'card'} onClick={() => patch({ layout: 'card' })}>{t('share.layout.card')}</button>
          </div>
          <label>{t('share.palette')}<select className="field" value={style.palette} onChange={e => patch({ palette: e.target.value as ShareStyle['palette'] })}>
            {Object.keys(SHARE_PALETTES).map(p => <option key={p} value={p}>{t(`share.palette.${p}`)}</option>)}
          </select></label>
          {style.layout === 'art' ? <label className="share-checkbox"><input type="checkbox" checked={style.transparent} onChange={e => patch({ transparent: e.target.checked })} />{t('share.transparent')}</label> : <>
            <label>{t('share.card.title')}<input className="field" maxLength={32} value={style.title} onChange={e => patch({ title: e.target.value })} /></label>
            <label>{t('share.card.author')}<input className="field" maxLength={24} value={style.author} placeholder={t('share.optional')} onChange={e => patch({ author: e.target.value })} /></label>
            <label>{t('share.card.caption')}<textarea className="field" maxLength={80} rows={3} value={style.caption} placeholder={t('share.optional')} onChange={e => patch({ caption: e.target.value })} /></label>
          </>}
        </fieldset>
        <span className="share-output-size mono">{format.toUpperCase()} · {size.width} × {size.height}</span>
        {format === 'svg' && <Help title="SVG" article="sharing" section="share.svg.help">{t('share.svg.help')}</Help>}
        <div className="share-save-actions">
          <FileShareButton blob={prepared?.blob} filename={prepared?.name ?? 'Sigilwright.png'} />
          <button className="btn primary" disabled={busy || previews && format === 'png' && !bitmap} onClick={() => void save()}><Icon name="export" size={14} />{t(busy ? 'share.media.saving' : 'share.media.save', { format: format.toUpperCase() })}</button>
          {format === 'png' && canCopyImage && <button className="btn" disabled={busy || previews && !bitmap} onClick={() => void save(true)}><Icon name={copied ? 'check' : 'copy'} size={14} />{t(copied ? 'share.copied' : 'share.image.copy')}</button>}
        </div>
      </div>
    </div>}
    {error && <p className="warn" role="alert">{error}</p>}
  </div>
}
