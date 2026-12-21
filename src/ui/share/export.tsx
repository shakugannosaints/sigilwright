import { getLocale, t } from '../../i18n'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DesignPackage } from '../../core/save/designPackage'
import { exportDesignPackage } from '../../core/save/designPackage'
import { SIGIL_APPEARANCE as A } from '../sigil/appearance'
import type { Bitmap } from '../sigil/bitmap'
import { InscriptionRing } from '../sigil/InscriptionRing'
import type { NestedUse } from '../sigil/nested'
import type { AlbumArtwork } from '../album/artwork'
import serifUrl from '../styles/fonts/NotoSerifSC.subset.woff2?url'
import sansUrl from '../styles/fonts/NotoSansSC.subset.woff2?url'
import jaSerifUrl from '../styles/fonts/NotoSerifJP.subset.woff2?url'
import jaSansUrl from '../styles/fonts/NotoSansJP.subset.woff2?url'
import ruSerifUrl from '../styles/fonts/NotoSerifJP.cyrillic.woff2?url'
import ruSansUrl from '../styles/fonts/NotoSansJP.cyrillic.woff2?url'
import { SHARE_PALETTES, shareSize, SigilCard, type ShareStyle } from './presentation'
import type { ShareSource } from './source'

const check = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Share cancelled', 'AbortError') }
const yieldTask = async (signal?: AbortSignal) => { await new Promise<void>(resolve => setTimeout(resolve, 0)); check(signal) }
const xml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
export const shareFilename = (source: ShareSource, style: ShareStyle, extension: string) =>
  // eslint-disable-next-line no-control-regex -- Strip filename control characters from player-authored names.
  `Sigilwright-${(style.layout === 'card' ? style.title || source.name : source.name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) || t('node.sigil')}${style.layout === 'card' ? t('ui.text.f26351f6af') : ''}.${extension}`
export const shareColors = (style: ShareStyle) => new Map([['--gold', SHARE_PALETTES[style.palette].ink], ['--ley', SHARE_PALETTES[style.palette].guide]])

/** Native paths and a finite shared DAG; never embed a screenshot in SVG. */
export function artworkSvg(art: AlbumArtwork, pixels: number, style: ShareStyle): string {
  const r = art.frame.radius, stroke = Math.max(1, pixels / 640 * 1.6), width = stroke * 2 * r / pixels
  const colors = shareColors(style), ids = new Map(art.plan.definitions.map((d, i) => [d.key, `sw-art-${i}`]))
  const use = (n: NestedUse) => `<use href="#${ids.get(n.ref)}" transform="translate(${n.c.x} ${n.c.y}) rotate(${n.rot * 180 / Math.PI}) scale(${n.r} ${n.r * (n.w ?? 1)})"/>`
  const defs = art.plan.definitions.map((d, i) => {
    const paths = d.paths.map((p, j) => {
      const mask = `sw-fade-${i}-${j}`, fade = p.fade
      const extent = Math.max(d.extent, fade?.to ?? 0) + .04
      const fadeDef = fade ? `<mask id="${mask}" maskUnits="userSpaceOnUse" x="${-extent}" y="${-extent}" width="${2 * extent}" height="${2 * extent}"><radialGradient id="${mask}-g" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${fade.to}">${[[0, 1], [.25, .8], [.5, .45], [.75, .15], [1, 0]].map(([k, a]) => `<stop offset="${(fade.from + k * (fade.to - fade.from)) / fade.to}" stop-color="#fff" stop-opacity="${a}"/>`).join('')}</radialGradient><rect x="${-extent}" y="${-extent}" width="${2 * extent}" height="${2 * extent}" fill="url(#${mask}-g)"/></mask>` : ''
      const opacity = p.opacity ?? A.nestedThumbOpacity * A.nestedDepthOpacity ** d.depth
      const color = colors.get(p.ink ?? '--gold') ?? (p.ink?.startsWith('rgb(') ? p.ink : A.fallbackInk)
      return `${fadeDef}<path d="${xml(p.d)}" stroke="${xml(color)}" stroke-opacity="${opacity}" stroke-width="${width * (p.width ?? A.nestedStroke)}"${p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : ''}${fade ? ` mask="url(#${mask})"` : ''}/>`
    }).join('')
    return `<g id="${ids.get(d.key)}">${paths}${d.children.map(use).join('')}</g>`
  }).join('')
  const ins = art.doc.ins?.text ? renderToStaticMarkup(<InscriptionRing spec={art.doc.ins} stroke={stroke * .9} pixelsPerUnit={pixels / (2 * r)} />)
    .replace(/var\((--[\w-]+)\)/g, (match, token: string) => colors.get(token) || match) : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="${-r} ${-r} ${2 * r} ${2 * r}"><defs>${defs}</defs><g transform="scale(1,-1)" fill="none" stroke-linecap="round" stroke-linejoin="round">${art.plan.roots.map(use).join('')}${ins}</g></svg>`
}

export function shareSvg(source: ShareSource, style: ShareStyle, artwork = artworkSvg(source.art, shareSize(style).art, style)): string {
  if (style.layout === 'card') {
    const child = artwork.replace(/<svg\b[^>]*>/, tag => tag.replace('<svg', '<svg x="48" y="180"').replace(/width="[^"]*"/, 'width="654"').replace(/height="[^"]*"/, 'height="654"'))
    return renderToStaticMarkup(<SigilCard source={source} style={style} artwork={<g dangerouslySetInnerHTML={{ __html: child }} />} />)
  }
  return style.transparent ? artwork : artwork.replace('</defs>', `</defs><rect x="${-source.art.frame.radius}" y="${-source.art.frame.radius}" width="${2 * source.art.frame.radius}" height="${2 * source.art.frame.radius}" fill="${SHARE_PALETTES[style.palette].background}"/>`)
}

const fontData = new Map<string, Promise<string>>()
function loadFont(url: string): Promise<string> {
  const cached = fontData.get(url)
  if (cached) return cached
  const data = fetch(url).then(async response => {
    if (!response.ok) throw new Error('Share font unavailable')
    const blob = await response.blob()
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }).catch(error => { fontData.delete(url); throw error })
  fontData.set(url, data)
  return data
}

async function embeddedFonts(locale: ReturnType<typeof getLocale>, card: string): Promise<string> {
  const fonts = [{ family: 'SW Serif', url: serifUrl, weight: '200 900' }, { family: 'SW Sans', url: sansUrl, weight: '100 900' }]
  if (locale === 'ja-JP') fonts.push({ family: 'SW Serif JP', url: jaSerifUrl, weight: '200 900' }, { family: 'SW Sans JP', url: jaSansUrl, weight: '100 900' })
  if (locale === 'ru-RU' || /[\u0400-\u052f]/.test(card)) fonts.push({ family: 'SW Serif', url: ruSerifUrl, weight: '200 900' }, { family: 'SW Sans', url: ruSansUrl, weight: '100 900' })
  const css = await Promise.all(fonts.map(async ({ family, url, weight }) => {
    const range = url === ruSerifUrl || url === ruSansUrl ? ';unicode-range:U+0400-052F' : ''
    return `@font-face{font-family:'${family}';src:url('${await loadFont(url)}') format('woff2');font-weight:${weight}${range}}`
  }))
  return `<style>${css.join('')}</style>`
}

export async function exportShareSvg(source: ShareSource, style: ShareStyle, signal?: AbortSignal): Promise<Blob> {
  check(signal); await yieldTask(signal)
  let svg = shareSvg(source, style)
  if (style.layout === 'card') svg = svg.replace('<defs>', `<defs>${await embeddedFonts(getLocale(), svg)}`)
  check(signal)
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
}

export async function exportSharePng(source: ShareSource, style: ShareStyle, bitmap: Bitmap, signal?: AbortSignal): Promise<Blob> {
  check(signal)
  const size = shareSize(style), canvas = document.createElement('canvas'), image = new Image()
  canvas.width = size.width; canvas.height = size.height
  try {
    if (style.layout === 'card') {
      const card = renderToStaticMarkup(<SigilCard source={source} style={style} artwork={<image x="48" y="180" width="654" height="654" href={bitmap.href} />} />)
      const plate = card.replace('<defs>', `<defs>${await embeddedFonts(getLocale(), card)}`)
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(plate)}`
    } else image.src = bitmap.href
    await image.decode(); check(signal); await yieldTask(signal)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Share canvas unavailable')
    if (style.layout === 'art' && !style.transparent) { ctx.fillStyle = SHARE_PALETTES[style.palette].background; ctx.fillRect(0, 0, size.width, size.height) }
    ctx.drawImage(image, 0, 0, size.width, size.height)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Share encode failed')), 'image/png'))
    check(signal)
    return blob
  } finally { image.src = ''; canvas.width = canvas.height = 0 }
}

/** Compress only on the code tab. The disposable worker leaves the UI usable. */
export async function exportShareCode(bundle: DesignPackage, signal?: AbortSignal): Promise<string> {
  check(signal)
  if (typeof Worker === 'undefined') { await yieldTask(signal); return exportDesignPackage(bundle) }
  const worker = new Worker(new URL('./code.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<string>((resolve, reject) => {
      const finish = (error?: Error, code?: string) => { signal?.removeEventListener('abort', abort); error ? reject(error) : resolve(code!) }
      const abort = () => finish(new DOMException('Share cancelled', 'AbortError'))
      signal?.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }: MessageEvent<{ code?: string; error?: string }>) => data.error ? finish(new Error(data.error)) : finish(undefined, data.code)
      worker.onerror = () => finish(new Error('Share code worker unavailable'))
      worker.postMessage(bundle)
    })
  } finally { worker.terminate() }
}
