import type { MouseEvent } from 'react'
import { t } from '../../i18n'
import { openContextMenu, type MenuEntry } from '../kit/ContextMenu'
import { downloadBlob } from '../kit/download'
import { useUI } from '../store'
import { useTipStore } from '../kit/Tip'

type WikiImage = SVGSVGElement | HTMLImageElement | HTMLCanvasElement
const IMAGE_SELECTOR = 'svg[data-wiki-diagram], svg[role="img"], img, canvas'
const SVG_STYLE = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'paint-order', 'vector-effect', 'visibility', 'display']

function hint(paste = false): void {
  useUI.getState().toast({ tone: 'plain', titleKey: paste ? 'wiki.ui.pasteHint' : 'wiki.ui.clipboardHint' })
}
function copy(action: () => Promise<void>): void {
  try {
    // Invoke immediately: image clipboard permission belongs to this menu click.
    void action().then(() => useUI.getState().toast({ tone: 'plain', titleKey: 'wiki.ui.copied' })).catch(() => hint())
  } catch { hint() }
}

/** Keep the normal browser selection and focus when a legacy copy is needed. */
async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return }
  const selection = window.getSelection(), active = document.activeElement
  const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange()) : []
  const field = document.createElement('textarea')
  field.value = text; field.readOnly = true
  field.style.cssText = 'position:fixed;left:-10000px;top:0;user-select:text'
  document.body.append(field)
  try { field.select(); if (!document.execCommand('copy')) throw new Error('Clipboard unavailable') }
  finally {
    field.remove()
    if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true })
    selection?.removeAllRanges(); for (const range of ranges) selection?.addRange(range)
  }
}

/** Freeze the live diagram's resolved colours before it leaves its CSS context. */
export async function wikiImagePng(source: WikiImage): Promise<Blob> {
  const rect = source.getBoundingClientRect()
  const scale = Math.min(2, 2048 / Math.max(1, rect.width, rect.height))
  const width = Math.max(1, Math.round(rect.width * scale)), height = Math.max(1, Math.round(rect.height * scale))
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Image canvas unavailable')
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg-0').trim() || '#0b0e1a'
  context.fillRect(0, 0, width, height)
  let url: string | undefined
  try {
    if (source instanceof HTMLCanvasElement) context.drawImage(source, 0, 0, width, height)
    else {
      let blob: Blob
      if (source instanceof SVGSVGElement) {
        const clone = source.cloneNode(true) as SVGSVGElement
        const originals = [source, ...source.querySelectorAll('*')], copies = [clone, ...clone.querySelectorAll('*')]
        originals.forEach((element, i) => {
          const style = getComputedStyle(element)
          for (const property of SVG_STYLE) (copies[i] as SVGElement).style.setProperty(property, style.getPropertyValue(property))
        })
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
        clone.setAttribute('width', String(width)); clone.setAttribute('height', String(height))
        clone.style.width = `${width}px`; clone.style.height = `${height}px`; clone.style.maxWidth = 'none'
        blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' })
      } else {
        const response = await fetch(source.currentSrc || source.src)
        if (!response.ok) throw new Error('Image unavailable')
        blob = await response.blob()
      }
      const image = new Image(); url = URL.createObjectURL(blob); image.src = url
      await image.decode(); context.drawImage(image, 0, 0, width, height)
    }
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image encoding unavailable')), 'image/png'))
  } finally { if (url) URL.revokeObjectURL(url); canvas.width = canvas.height = 0 }
}

export function copyWikiImage(image: WikiImage): void {
  copy(async () => {
    const pending = wikiImagePng(image)
    void pending.catch(() => undefined)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pending })])
  })
}

/** Snapshot selection before the menu takes focus, and keep it inside this WIKI. */
function selectedText(root: HTMLElement): string {
  const selection = window.getSelection()
  return selection?.anchorNode && selection.focusNode && root.contains(selection.anchorNode) && root.contains(selection.focusNode) ? selection.toString() : ''
}
export function selectWikiArticle(article: HTMLElement): void {
  const range = document.createRange(); range.selectNodeContents(article)
  const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range)
}

function fieldMenu(field: HTMLInputElement | HTMLTextAreaElement): MenuEntry[] {
  const value = field.value, start = field.selectionStart ?? 0, end = field.selectionEnd ?? 0
  const text = value.slice(start, end), editable = !field.disabled && !field.readOnly
  const replace = (insert: string) => {
    if (!field.isConnected || field.value !== value) throw new Error('Text field changed')
    const allowed = field.maxLength < 0 ? insert : insert.slice(0, Math.max(0, field.maxLength - value.length + end - start))
    const next = value.slice(0, start) + allowed + value.slice(end)
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, next)
    field.focus({ preventScroll: true }); field.setSelectionRange(start + allowed.length, start + allowed.length)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  return [
    { label: t('wiki.ui.copySelection'), icon: 'copy', hint: 'Ctrl+C', disabled: !text, onSelect: () => copy(() => copyText(text)) },
    { label: t('wiki.ui.cut'), icon: 'cut', hint: 'Ctrl+X', disabled: !editable || !text, onSelect: () => copy(async () => { await copyText(text); replace('') }) },
    { label: t('wiki.ui.paste'), icon: 'import', hint: 'Ctrl+V', disabled: !editable || !navigator.clipboard?.readText, onSelect: () => { void navigator.clipboard.readText().then(replace).catch(() => hint(true)) } },
    'sep',
    { label: t('wiki.ui.selectAll'), icon: 'select', hint: 'Ctrl+A', disabled: !value, onSelect: () => { field.focus({ preventScroll: true }); field.select() } },
  ]
}

export function wikiContextMenu(event: MouseEvent<HTMLDivElement>): void {
  const target = event.target
  if (!(target instanceof Element)) return
  event.preventDefault(); event.stopPropagation()
  const root = event.currentTarget, field = target.closest('input, textarea')
  let items: MenuEntry[]
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) items = fieldMenu(field)
  else {
    const article = root.querySelector<HTMLElement>('.wiki-article'), text = selectedText(root)
    const image = target.closest<WikiImage>(IMAGE_SELECTOR)
    items = []
    if (image) {
      items.push({ label: t('share.image.copy'), icon: 'copy', disabled: typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write, onSelect: () => copyWikiImage(image) },
        { label: t('wiki.ui.saveImage'), icon: 'export', onSelect: () => {
          const filename = `Sigilwright-Wiki-${image.getAttribute('data-wiki-diagram') || 'image'}.png`
          void wikiImagePng(image).then(blob => downloadBlob(blob, filename)).catch(() => hint())
        } }, 'sep')
    }
    const articleText = article?.innerText.trim() ?? ''
    items.push({ label: t('wiki.ui.copySelection'), icon: 'copy', hint: 'Ctrl+C', disabled: !text, onSelect: () => copy(() => copyText(text)) },
      { label: t('wiki.ui.copyArticle'), icon: 'copy', disabled: !articleText, onSelect: () => copy(() => copyText(articleText)) },
      'sep', { label: t('wiki.ui.selectAll'), icon: 'select', disabled: !article, onSelect: () => { if (article) selectWikiArticle(article) } })
  }
  useTipStore.getState().clear()
  const rect = target.getBoundingClientRect()
  openContextMenu(event.clientX || rect.left, event.clientY || rect.bottom, items, t('wiki.ui.title'))
}
