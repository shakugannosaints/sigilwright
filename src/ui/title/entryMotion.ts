type Destination = 'studio' | 'blueprint'
let pending: { destination: Destination; interrupted: boolean } | undefined

export function beginEntryMotion(destination: Destination) {
  pending = { destination, interrupted: false }
}

const reduceMotion = () => document.documentElement.classList.contains('reduce-motion')
  || matchMedia('(prefers-reduced-motion: reduce)').matches
const inView = (box: DOMRect) => box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight

/** Draw in the edge's own SVG group so the pulse follows the current pan and zoom. */
function traceBlueprintEdge(edge: SVGPathElement) {
  const trace = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  trace.setAttribute('d', edge.getAttribute('d')!)
  trace.setAttribute('pathLength', '1')
  trace.setAttribute('class', 'entry-wire')
  edge.after(trace)
  const light = trace.animate([
    {strokeDashoffset: 1, opacity: 0},
    {strokeDashoffset: .78, opacity: 1, offset: .15},
    {strokeDashoffset: 0, opacity: 0},
  ], {duration: 500, easing: 'ease-out'})
  light.onfinish = () => trace.remove()
  return () => { light.cancel(); trace.remove() }
}

export function presentEntryView(view: string, preparing: boolean) {
  const desk = document.getElementById('entry-desk')
  if (!desk) return
  delete desk.dataset.depart
  if (view === 'title' && !preparing) {
    pending = undefined
    desk.hidden = false
    desk.dataset.step = '4'
    return
  }
  desk.hidden = true
  if (!pending || pending.destination !== view || reduceMotion()) { pending = undefined; return }
  if (preparing) { pending.interrupted = true; return }
  const {destination, interrupted} = pending
  pending = undefined
  // Let the preparation or recovery surface keep the stage once it has appeared.
  if (interrupted && destination === 'studio') return

  const traveller = desk.querySelector<HTMLElement>('.desk-traveller')!
  const ring = desk.querySelector<SVGCircleElement>('.desk-ward')!
  const edges = document.getElementsByClassName('react-flow__edge-path')
  desk.hidden = interrupted
  desk.dataset.depart = destination
  const start = performance.now()
  let frame = 0, flight: Animation | undefined, clearTrace: (() => void) | undefined
  const finish = () => { desk.hidden = true; delete desk.dataset.depart }
  const seek = () => {
    if (reduceMotion()) { finish(); return }
    const elapsed = performance.now() - start
    if (destination === 'studio') {
      const target = document.querySelector<SVGCircleElement>('[data-entry-ward]')?.getBoundingClientRect()
      if (target && target.width > 16 && inView(target)) {
        const from = ring.getBoundingClientRect(), scale = target.width / from.width
        if (scale < .15 || scale > 4) { finish(); return }
        const dx = target.x + target.width / 2 - from.x - from.width / 2
        const dy = target.y + target.height / 2 - from.y - from.height / 2
        flight = traveller.animate([
          {transform: 'none', opacity: 1},
          {offset: .72, opacity: .85},
          {transform: `translate(${dx}px,${dy}px) scale(${scale})`, opacity: 0},
        ], {duration: 520, easing: 'cubic-bezier(.25,.7,.2,1)', fill: 'forwards'})
        flight.onfinish = finish
        return
      }
    } else {
      if (elapsed > 180) desk.hidden = true
      for (let i = 0; i < 16; i++) {
        const edge = edges.item(i) as SVGPathElement | null
        if (!edge) break
        const box = edge.getBoundingClientRect()
        if (box.width + box.height <= 1 || !inView(box)) continue
        clearTrace = traceBlueprintEdge(edge)
        if (desk.hidden) finish()
        else {
          flight = traveller.animate([{opacity: 1}, {opacity: 0}], {duration: 160, fill: 'forwards'})
          flight.onfinish = finish
        }
        return
      }
    }
    if (elapsed < (destination === 'studio' ? 180 : 650)) frame = requestAnimationFrame(seek)
    else finish()
  }
  frame = requestAnimationFrame(seek)
  const cancel = () => { cancelAnimationFrame(frame); flight?.cancel(); clearTrace?.(); finish() }
  window.addEventListener('resize', cancel, {once: true})
  return () => { window.removeEventListener('resize', cancel); cancel() }
}
