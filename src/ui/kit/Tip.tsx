import { createPortal } from 'react-dom'
import { cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { create } from 'zustand'

interface TipState {
  content: ReactNode | null
  x: number
  y: number
  /** Shown by touch: stays until the next tap anywhere. */
  sticky: boolean
  show(content: ReactNode, x: number, y: number, sticky?: boolean): void
  move(x: number, y: number): void
  hide(): void
}

export const useTipStore = create<TipState>(set => ({
  content: null,
  x: 0,
  y: 0,
  sticky: false,
  show: (content, x, y, sticky = false) => set({ content, x, y, sticky }),
  move: (x, y) => set({ x, y }),
  hide: () => set({ content: null }),
}))

/** Plain text of a tooltip's title, used as the accessible name of icon controls. */
function labelOf(node: ReactNode): string | undefined {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) { for (const n of node) { const l = labelOf(n); if (l) return l } return undefined }
  if (isValidElement(node)) {
    const p = node.props as { title?: ReactNode; children?: ReactNode }
    return labelOf(p.title) ?? labelOf(p.children)
  }
  return undefined
}

/**
 * Touch: the Tips under the finger register on press (innermost first); a long press that opens no menu shows
 * the innermost one, anchored under its element.
 */
const touchReg: { stamp: number; list: { el: Element; resolve: () => ReactNode }[] } = { stamp: -1, list: [] }
const showAt = (el: Element, content: ReactNode) => {
  const r = el.getBoundingClientRect()
  useTipStore.getState().show(content, r.left + Math.min(r.width / 2, 24) - 14, r.bottom - 10, true)
}
export function showTouchTip(target: Element): boolean {
  const hit = touchReg.list.find(x => x.el.contains(target))
  if (!hit) return false
  const c = hit.resolve()
  if (!c) return false
  showAt(hit.el, c)
  return true
}

/** Wrap any element to show a tooltip on hover or keyboard focus. */
export function Tip({ content, children, delay = 180, label }: { content: ReactNode | (() => ReactNode); children: ReactElement; delay?: number; label?: string }) {
  const timer = useRef<number | undefined>(undefined)
  const inside = useRef(false)
  useEffect(() => () => { window.clearTimeout(timer.current); if (inside.current) useTipStore.getState().hide() }, [])
  if (!isValidElement(children)) return children
  const resolve = () => (typeof content === 'function' ? (content as () => ReactNode)() : content)
  const props = children.props as Record<string, unknown>
  const name = label ?? (typeof content === 'function' ? undefined : labelOf(content))
  return cloneElement(children as ReactElement<Record<string, unknown>>, {
    ...(name && props['aria-label'] === undefined ? { 'aria-label': name } : {}),
    onPointerEnter: (e: React.PointerEvent) => {
      ;(props.onPointerEnter as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') return
      inside.current = true
      const { clientX, clientY } = e
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { if (inside.current) useTipStore.getState().show(resolve(), clientX, clientY) }, delay)
    },
    onPointerMove: (e: React.PointerEvent) => {
      ;(props.onPointerMove as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') return
      if (useTipStore.getState().content) useTipStore.getState().move(e.clientX, e.clientY)
    },
    onPointerLeave: (e: React.PointerEvent) => {
      ;(props.onPointerLeave as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') return
      inside.current = false
      window.clearTimeout(timer.current)
      useTipStore.getState().hide()
    },
    onPointerDown: (e: React.PointerEvent) => {
      ;(props.onPointerDown as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (e.pointerType === 'touch') {
        if (touchReg.stamp !== e.timeStamp) { touchReg.stamp = e.timeStamp; touchReg.list = [] }
        touchReg.list.push({ el: e.currentTarget as Element, resolve })
      }
      window.clearTimeout(timer.current)
      useTipStore.getState().hide()
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      ;(props.onFocus as ((e: React.FocusEvent) => void) | undefined)?.(e)
      // keyboard focus only: pointer clicks already had their hover tip
      if (!e.currentTarget.matches(':focus-visible')) return
      const r = e.currentTarget.getBoundingClientRect()
      inside.current = true
      useTipStore.getState().show(resolve(), r.right - 6, r.bottom - 6)
    },
    onBlur: (e: React.FocusEvent) => {
      ;(props.onBlur as ((e: React.FocusEvent) => void) | undefined)?.(e)
      inside.current = false
      useTipStore.getState().hide()
    },
  })
}

export function TipLayer() {
  const { content, x, y, sticky } = useTipStore()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!sticky || !content) return
    let armed = false
    const arm = window.setTimeout(() => { armed = true }, 0)
    const off = (e: PointerEvent) => { if (armed && !ref.current?.contains(e.target as Node)) useTipStore.getState().hide() }
    const scroll = () => useTipStore.getState().hide()
    document.addEventListener('pointerdown', off, true)
    window.addEventListener('resize', scroll)
    return () => { window.clearTimeout(arm); document.removeEventListener('pointerdown', off, true); window.removeEventListener('resize', scroll) }
  }, [sticky, content])
  const [pos, setPos] = useState({ left: x + 14, top: y + 16 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    let left = x + 14, top = y + 18
    if (left + w > window.innerWidth - 8) left = x - w - 12
    if (top + h > window.innerHeight - 8) top = y - h - 12
    setPos({ left: Math.max(8, left), top: Math.max(8, top) })
  }, [x, y, content])
  if (!content) return null
  return createPortal(<div className="tip" ref={ref} style={pos}>{content}</div>, document.body)
}

/** The "?" help icon: explanations live here instead of on screen. */
export function Help({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const body = <>{title && <div className="tip-title">{title}</div>}{children}</>
  const touched = useRef(false)
  return (
    <Tip content={body} delay={60}>
      <span className="help" role="button" tabIndex={0} aria-label={labelOf(title) ? `${labelOf(title)} · ?` : '?'}
        onPointerDown={e => { touched.current = e.pointerType === 'touch' }}
        onClick={e => { if (!touched.current) return; e.stopPropagation(); showAt(e.currentTarget, body) }}>?</span>
    </Tip>
  )
}

export function TipBody({ title, body, flavor, extra }: { title: ReactNode; body?: ReactNode; flavor?: ReactNode; extra?: ReactNode }) {
  return (
    <>
      <div className="tip-title">{title}</div>
      {body && <div>{body}</div>}
      {extra}
      {flavor && <div className="tip-flavor">{flavor}</div>}
    </>
  )
}
