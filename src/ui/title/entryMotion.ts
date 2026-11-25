import { useCallback, useLayoutEffect, useState } from 'react'

export type EntryDestination = 'studio' | 'blueprint'
const motionQuery = '(prefers-reduced-motion: reduce)'
const reduced = () => document.documentElement.classList.contains('reduce-motion') || matchMedia(motionQuery).matches

/** Keep the actual menu on screen for the opening beat, before mounting the workspace. */
export async function leaveEntryMenu(menu: HTMLElement) {
  const desk = document.getElementById('entry-desk')
  if (!desk || reduced()) return false
  desk.dataset.phase = 'opening'
  menu.inert = true
  const fade = menu.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(-10px)'}],
    {duration: 230, easing: 'ease-in', fill: 'forwards'})
  try {
    await fade.finished
    return menu.isConnected && !reduced()
  } finally {
    // Keep the final pose through the route commit, including a synchronous save handoff.
    requestAnimationFrame(() => {
      fade.cancel()
      menu.inert = false
      if (desk.dataset.phase === 'opening') delete desk.dataset.phase
    })
  }
}

export function useEntryMotion(view: string, preparing: boolean, failed: boolean) {
  const [destination, begin] = useState<EntryDestination>()
  const finish = useCallback(() => begin(undefined), [])
  const active = destination === view
  const arrival = active && !preparing ? destination : undefined
  useLayoutEffect(() => {
    const desk = document.getElementById('entry-desk')
    if (!desk) return
    desk.hidden = view !== 'title' && (!active || failed)
    if (active && !failed) desk.dataset.phase = preparing ? 'preparing' : 'waiting'
    else {
      delete desk.dataset.phase
      if (view === 'title') desk.dataset.step = '4'
      if (destination) finish()
    }
  }, [view, destination, active, preparing, failed, finish])

  useLayoutEffect(() => {
    if (!arrival) return
    const media = matchMedia(motionQuery)
    const keydown = (event: KeyboardEvent) => {
      event.stopImmediatePropagation()
      if (event.key === 'Escape') { event.preventDefault(); finish() }
    }
    window.addEventListener('keydown', keydown, true)
    window.addEventListener('resize', finish)
    media.addEventListener('change', finish)
    return () => {
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('resize', finish)
      media.removeEventListener('change', finish)
    }
  }, [arrival, finish])
  return {arrival, begin, finish}
}

/** An even-odd path punches a circular window through the full sheet. */
function cutPaper(width: number, height: number, x: number, y: number, r: number) {
  return `path(evenodd, "M0 0 H${width} V${height} H0 Z M${x-r} ${y} a${r} ${r} 0 1 0 ${2*r} 0 a${r} ${r} 0 1 0 ${-2*r} 0 Z")`
}

function traceBlueprintEdge(area: DOMRect) {
  const edges = document.getElementsByClassName('react-flow__edge-path')
  for (let i = 0; i < 16; i++) {
    const edge = edges.item(i)
    if (!edge) break
    const box = edge.getBoundingClientRect()
    if (box.width + box.height <= 1 || box.right < area.left || box.left > area.right || box.bottom < area.top || box.top > area.bottom) continue
    const trace = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    trace.setAttribute('d', edge.getAttribute('d')!)
    trace.setAttribute('pathLength', '1')
    trace.setAttribute('class', 'entry-wire')
    edge.after(trace)
    const light = trace.animate([{strokeDashoffset: 1, opacity: 0}, {strokeDashoffset: .78, opacity: 1, offset: .15}, {strokeDashoffset: 0, opacity: 0}],
      {duration: 460, easing: 'ease-out'})
    light.onfinish = () => trace.remove()
    return () => { light.cancel(); trace.remove() }
  }
}

/** Mounted inside the view's Suspense boundary, after the real studio or blueprint commits. */
export function EntryLanding({destination, finish}: {destination: EntryDestination; finish: () => void}) {
  useLayoutEffect(() => {
    const animations: Animation[] = []
    let frame = 0, timer = 0, clearTrace: (() => void) | undefined
    const land = () => {
      const desk = document.getElementById('entry-desk')!
      const studio = destination === 'studio'
      const surface = document.querySelector<HTMLElement>(studio ? '.studio-stage' : '.bp-graph-row')!
      const drawing = studio ? surface.querySelector<SVGSVGElement>('[data-studio-layer="geometry"]') : null
      const field = (drawing ?? surface.querySelector('.bp-workarea'))?.getBoundingClientRect()
      if (reduced() || !field?.width || !field.height) { finish(); return }
      if (drawing) {
        // React can commit the measured SVG one frame after the canvas itself has resized.
        const canvas = drawing.parentElement!
        if (drawing.width.baseVal.value !== canvas.clientWidth || drawing.height.baseVal.value !== canvas.clientHeight) {
          frame = requestAnimationFrame(land)
          return
        }
      }
      const ring = desk.querySelector('.desk-ward')!.getBoundingClientRect()
      const source = {x: ring.x + ring.width / 2, y: ring.y + ring.height / 2, radius: ring.width / 2}
      const ward = drawing?.querySelector('[data-entry-ward]')?.getBoundingClientRect()
      let target = {x: field.x + field.width / 2, y: field.y + field.height / 2, radius: Math.min(field.width, field.height) * .35}
      if (ward) {
        const x = ward.x + ward.width / 2, y = ward.y + ward.height / 2
        // A saved pan or extreme zoom can leave the ward outside the visible paper.
        if (x >= field.left && x <= field.right && y >= field.top && y <= field.bottom &&
            ward.width > ring.width * .25 && ward.width < ring.width * 3) {
          target = {x, y, radius: ward.width / 2}
        }
      }
      const dx = target.x - source.x, dy = target.y - source.y, scale = target.radius / source.radius
      const {width, height} = desk.getBoundingClientRect()
      const reach = Math.hypot(Math.max(target.x, width-target.x), Math.max(target.y, height-target.y)) + 2
      const opening = (offset: number, radius: number) => ({
        offset, clipPath: cutPaper(width, height, source.x + dx*offset, source.y + dy*offset, radius),
      })
      const timing = {duration: 1080, easing: 'cubic-bezier(.42,.06,.24,1)', fill: 'both'} as const
      desk.dataset.phase = 'landing'
      const paper = desk.querySelector('.desk-paper')!.animate([
        opening(0, .5), opening(.36, source.radius * .54), opening(.68, target.radius * 1.16), opening(1, reach),
      ], timing)
      const travel = `translate(${dx}px,${dy}px) scale(${scale})`
      const dial = desk.querySelector('.desk-traveller')!.animate([{transform: 'none'}, {transform: travel}], timing)
      const pin = `${source.x}px ${source.y}px`
      const sheet = desk.querySelector('.desk-sheets')!.animate([
        {transformOrigin: pin, transform: 'none'}, {transformOrigin: pin, transform: travel},
      ], timing)
      const ink = desk.querySelector('.desk-dial')!.animate([
        {opacity: 1}, {opacity: .94, offset: .36}, {opacity: .42, offset: .7}, {opacity: 0, offset: .94}, {opacity: 0},
      ], timing)
      const bounds = surface.getBoundingClientRect()
      const origin = `${target.x-bounds.x}px ${target.y-bounds.y}px`
      const live = surface.animate([
        {transformOrigin: origin, transform: `translate(${-dx}px,${-dy}px) scale(${1/scale})`},
        {transformOrigin: origin, transform: 'translate(0,0) scale(1)'},
      ], timing)
      animations.push(paper, dial, sheet, ink, live)
      if (!studio) timer = window.setTimeout(() => { clearTrace = traceBlueprintEdge(field) }, 610)
      paper.onfinish = finish
    }
    // Let the studio's ResizeObserver and the blueprint's initial fit commit their geometry.
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(land) })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      clearTrace?.()
      for (const animation of animations) animation.cancel()
    }
  }, [destination, finish])
  return null
}
