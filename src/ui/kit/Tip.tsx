import { createPortal } from 'react-dom'
import { cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { create } from 'zustand'

interface TipState {
  content: ReactNode | null
  x: number
  y: number
  show(content: ReactNode, x: number, y: number): void
  move(x: number, y: number): void
  hide(): void
}

export const useTipStore = create<TipState>(set => ({
  content: null,
  x: 0,
  y: 0,
  show: (content, x, y) => set({ content, x, y }),
  move: (x, y) => set({ x, y }),
  hide: () => set({ content: null }),
}))

/** Wrap any element to show a tooltip on hover. */
export function Tip({ content, children, delay = 180 }: { content: ReactNode | (() => ReactNode); children: ReactElement; delay?: number }) {
  const timer = useRef<number | undefined>(undefined)
  const inside = useRef(false)
  useEffect(() => () => { window.clearTimeout(timer.current); if (inside.current) useTipStore.getState().hide() }, [])
  if (!isValidElement(children)) return children
  const resolve = () => (typeof content === 'function' ? (content as () => ReactNode)() : content)
  const props = children.props as Record<string, unknown>
  return cloneElement(children as ReactElement<Record<string, unknown>>, {
    onPointerEnter: (e: React.PointerEvent) => {
      ;(props.onPointerEnter as ((e: React.PointerEvent) => void) | undefined)?.(e)
      inside.current = true
      const { clientX, clientY } = e
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { if (inside.current) useTipStore.getState().show(resolve(), clientX, clientY) }, delay)
    },
    onPointerMove: (e: React.PointerEvent) => {
      ;(props.onPointerMove as ((e: React.PointerEvent) => void) | undefined)?.(e)
      if (useTipStore.getState().content) useTipStore.getState().move(e.clientX, e.clientY)
    },
    onPointerLeave: (e: React.PointerEvent) => {
      ;(props.onPointerLeave as ((e: React.PointerEvent) => void) | undefined)?.(e)
      inside.current = false
      window.clearTimeout(timer.current)
      useTipStore.getState().hide()
    },
    onPointerDown: (e: React.PointerEvent) => {
      ;(props.onPointerDown as ((e: React.PointerEvent) => void) | undefined)?.(e)
      window.clearTimeout(timer.current)
      useTipStore.getState().hide()
    },
  })
}

export function TipLayer() {
  const { content, x, y } = useTipStore()
  const ref = useRef<HTMLDivElement>(null)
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
  return (
    <Tip content={<>{title && <div className="tip-title">{title}</div>}{children}</>} delay={60}>
      <span className="help" aria-label="?">?</span>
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
