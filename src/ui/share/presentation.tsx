import type { ReactNode } from 'react'
import { fmtQuality } from '../../core/math/format'
import { getLocale, t, useLocale } from '../../i18n'
import type { ShareSource } from './source'

export const SHARE_PALETTES = {
  night: { background: '#0b0e1a', panel: '#141b30', ink: '#e8c47a', text: '#ede7d8', guide: '#6fe3ff' },
  frost: { background: '#0c1b25', panel: '#18313f', ink: '#b9dcee', text: '#e7f2f7', guide: '#7ccfdf' },
  paper: { background: '#f3ead5', panel: '#e7dbc1', ink: '#755731', text: '#332a20', guide: '#376b79' },
} as const
export interface ShareStyle {
  layout: 'art' | 'card'
  palette: keyof typeof SHARE_PALETTES
  transparent: boolean
  title: string
  author: string
  caption: string
}
export const shareStyle = (name: string): ShareStyle => ({ layout: 'art', palette: 'night', transparent: false, title: name, author: '', caption: '' })
export const shareSize = (style: ShareStyle) => style.layout === 'card' ? { width: 1500, height: 2100, art: 1308 } : { width: 2048, height: 2048, art: 2048 }

/** A bounded text layout shared by the card preview and both file formats. */
export function cardLines(text: string, columns: number, limit: number): string[] {
  // eslint-disable-next-line no-control-regex -- Remove XML-incompatible controls while retaining line breaks for card layout.
  const lines: string[] = [], paragraphs = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replaceAll('\r', '').split('\n')
  for (const paragraph of paragraphs) {
    let line = '', width = 0
    for (const char of paragraph) {
      const advance = /[MW@#%&]/.test(char) ? 1 : /[\x20-\x7e]/.test(char) ? .6 : 1
      if (width + advance > columns && line) { lines.push(line); line = ''; width = 0 }
      line += char; width += advance
    }
    lines.push(line)
  }
  if (lines.length > limit) { lines.length = limit; lines[limit - 1] = [...lines[limit - 1]].slice(0, -1).join('') + '…' }
  return lines
}

/** Small decorative frame around the complete artwork square: rays are never
 * clipped to a circular window. No presentation field enters the saved design. */
export function SigilCard({ source, style, artwork }: { source: ShareSource; style: ShareStyle; artwork: ReactNode }) {
  useLocale()
  const locale = getLocale()
  const sans = locale === 'ja-JP' ? "'SW Sans JP', 'SW Sans', sans-serif" : "'SW Sans', sans-serif"
  const serif = locale === 'ja-JP' ? "'SW Serif JP', 'SW Serif', serif" : "'SW Serif', serif"
  const c = SHARE_PALETTES[style.palette], title = cardLines(style.title || source.name, 20, 2), caption = cardLines(style.caption, 30, 3)
  const meta = source.recognition
    ? `${t('album.title')} · ${t(`album.stage.${source.recognition.stage ?? 3}`)} · P ${fmtQuality(source.recognition.P)}`
    : t('share.card.collection')
  return <svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100" viewBox="0 0 750 1050" role="img" aria-label={style.title || source.name}>
    <defs>
      <linearGradient id="sw-card-ground" x2="1" y2="1"><stop stopColor={c.panel} /><stop offset="1" stopColor={c.background} /></linearGradient>
      <linearGradient id="sw-card-metal"><stop stopColor={c.ink} stopOpacity=".5" /><stop offset=".5" stopColor={c.ink} /><stop offset="1" stopColor={c.ink} stopOpacity=".5" /></linearGradient>
    </defs>
    <rect width="750" height="1050" rx="24" fill="url(#sw-card-ground)" />
    <g fill="none" stroke="url(#sw-card-metal)">
      <rect x="18" y="18" width="714" height="1014" rx="17" strokeWidth="2" />
      <rect x="28" y="28" width="694" height="994" rx="12" strokeWidth=".6" />
      {[[42, 42, 0], [708, 42, 90], [708, 1008, 180], [42, 1008, 270]].map(([x, y, rot]) => <path key={`${x},${y}`} d="M0 42V0H42M7 27V7H27M0 0L19 19M17 19L19 17L21 19L19 21Z" transform={`translate(${x} ${y}) rotate(${rot})`} strokeWidth="1" />)}
      <path d="M74 155H340L375 167L410 155H676M74 842H340L375 830L410 842H676M74 978H340L375 967L410 978H676" strokeWidth=".8" opacity=".6" />
    </g>
    <text x="375" y="59" textAnchor="middle" fontFamily={sans} fontSize="12" letterSpacing="3" fill={c.ink} opacity=".7">{t('ui.text.40508564d9')}</text>
    <g fill={c.text} fontFamily={serif} textAnchor="middle">
      {title.map((line, i) => <text key={i} x="375" y={title.length > 1 ? 103 + i * 36 : 121} fontSize="30">{line}</text>)}
    </g>
    {artwork}
    <text x="375" y="868" textAnchor="middle" fontFamily={sans} fontSize="14" fill={c.ink}>{meta}</text>
    <g fill={c.text} opacity=".8" fontFamily={serif} textAnchor="middle">
      {caption.map((line, i) => <text key={i} x="375" y={903 + i * 24} fontSize="20">{line}</text>)}
    </g>
    <g fontFamily={sans} fontSize="12" fill={c.ink} opacity=".7">
      <text x="74" y="1004" letterSpacing="1.5">{t('share.card.collection')}</text>
      <text x="676" y="1004" textAnchor="end">{cardLines(style.author, 22, 1)[0]}</text>
    </g>
  </svg>
}
