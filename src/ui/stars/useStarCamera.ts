import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { wheelGesture } from '../kit/wheelGesture'

export const STAR_WIDTH = 1000, STAR_HEIGHT = 600
export const MIN_STAR_ZOOM = .3, MAX_STAR_ZOOM = 3
export type StarCamera = { x: number; y: number; zoom: number }
export type StarCameraBounds = {minX:number;maxX:number;minY:number;maxY:number}
const defaultBounds:StarCameraBounds={minX:0,maxX:STAR_WIDTH,minY:0,maxY:STAR_HEIGHT}
const initial = (): StarCamera => ({ x: STAR_WIDTH / 2, y: STAR_HEIGHT / 2, zoom: 1 })
const bounded = (c: StarCamera,b=defaultBounds): StarCamera => ({ ...c, x: Math.max(b.minX, Math.min(b.maxX, c.x)), y: Math.max(b.minY, Math.min(b.maxY, c.y)) })
/** Keep the world point under the cursor stationary when the scale changes. */
export function zoomStarCamera(c: StarCamera, factor: number, anchor = { x: c.x, y: c.y },bounds=defaultBounds): StarCamera {
  const zoom = Math.max(MIN_STAR_ZOOM, Math.min(MAX_STAR_ZOOM, c.zoom * factor))
  return bounded({ zoom, x: anchor.x + (c.x - anchor.x) * c.zoom / zoom, y: anchor.y + (c.y - anchor.y) * c.zoom / zoom },bounds)
}

export function useStarCamera(sky: string, start?: Partial<StarCamera>, bounds=defaultBounds) {
  const svg = useRef<SVGSVGElement>(null)
  const [camera, setCamera] = useState(() => ({...initial(),...start}))
  const current = useRef(camera)
  const pointers = useRef(new Map<number, { x: number; y: number; startX: number; startY: number }>())
  const moved = useRef(false)
  useEffect(() => {
    const cancel = () => { pointers.current.clear(); moved.current = true }
    const hidden = () => { if (document.hidden) cancel() }
    window.addEventListener('blur', cancel); window.addEventListener('pagehide', cancel); window.addEventListener('resize', cancel)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('blur', cancel); window.removeEventListener('pagehide', cancel); window.removeEventListener('resize', cancel); document.removeEventListener('visibilitychange', hidden) }
  }, [])
  const update = (c: StarCamera) => { current.current = c; setCamera(c) }
  const reset = () => { pointers.current.clear(); moved.current = false; update({...initial(),...start}) }
  useEffect(reset, [sky,start?.x,start?.y,start?.zoom])
  const point = (x: number, y: number) => {
    const matrix = svg.current?.getScreenCTM()
    return matrix ? new DOMPoint(x, y).matrixTransform(matrix.inverse()) : undefined
  }
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const gesture = wheelGesture(e, el.clientHeight, true)
      if (!gesture.zoom) {
        const matrix = el.getScreenCTM()
        if (matrix) {
          const from = new DOMPoint(0, 0).matrixTransform(matrix.inverse())
          const to = new DOMPoint(gesture.dx, gesture.dy).matrixTransform(matrix.inverse())
          update(bounded({ ...current.current, x: current.current.x + to.x - from.x, y: current.current.y + to.y - from.y },bounds))
        }
        return
      }
      const anchor = point(e.clientX, e.clientY)
      if (anchor) {
        const delta = gesture.delta
        update(zoomStarCamera(current.current, Math.exp(-Math.max(-500, Math.min(500, delta)) * .002), anchor,bounds))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    if (e.pointerType === 'touch' && e.isPrimary) pointers.current.clear()
    if (!pointers.current.size) moved.current = false
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY })
    // Leave taps on their original star; capture only once a drag begins.
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const old = pointers.current.get(e.pointerId)
    if (!old) return
    const prev = [...pointers.current.values()]
    if (!moved.current && pointers.current.size < 2 && Math.hypot(e.clientX - old.startX, e.clientY - old.startY) < 5) return
    moved.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { ...old, x: e.clientX, y: e.clientY })
    const next = [...pointers.current.values()]
    if (prev.length === 2) {
      const midpoint = (p: typeof prev) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 })
      const a = midpoint(prev), b = midpoint(next), from = point(a.x, a.y), to = point(b.x, b.y)
      const distance = (p: typeof prev) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
      if (from && to) {
        const c = bounded({ ...current.current, x: current.current.x + from.x - to.x, y: current.current.y + from.y - to.y },bounds)
        update(zoomStarCamera(c, distance(next) / Math.max(1, distance(prev)), from,bounds))
      }
    } else if (prev.length === 1) {
      const from = point(old.x, old.y), to = point(e.clientX, e.clientY)
      if (from && to) update(bounded({ ...current.current, x: current.current.x + from.x - to.x, y: current.current.y + from.y - to.y },bounds))
    }
  }
  const up = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  return {
    svg, camera, reset, focus:(x:number,y:number,zoom:number)=>update(bounded({x,y,zoom},bounds)),zoom: (factor: number) => update(zoomStarCamera(current.current, factor,undefined,bounds)),
    viewBox: `${camera.x - STAR_WIDTH / camera.zoom / 2} ${camera.y - STAR_HEIGHT / camera.zoom / 2} ${STAR_WIDTH / camera.zoom} ${STAR_HEIGHT / camera.zoom}`,
    events: {
      onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up,
      onLostPointerCapture: (e: PointerEvent<SVGSVGElement>) => { pointers.current.delete(e.pointerId) },
      onClickCapture: (e: MouseEvent<SVGSVGElement>) => { if (moved.current && e.detail !== 0) { e.preventDefault(); e.stopPropagation() } },
    },
  }
}
