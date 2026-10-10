import { smooth } from './inkTransitionDrawing'

interface Point { x: number; y: number }
interface Facet { points: Point[]; inner: boolean; center: Point }
const IMPACT = 3.35, RELEASE = 3.73, END = 4.8

/** One shared crack network supplies both the intact pane and its fragments.
 * Adjacent pieces follow the same jagged edge; fragments retain the frozen UI. */
export function inkGlassFracture(width: number, height: number) {
  let seed = 0x51a17
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000 }
  const center = { x: width * .48, y: height * .49 }, unit = Math.min(width, height)
  const perimeter = [[0, 0], [.23, 0], [.55, 0], [.83, 0], [1, 0], [1, .36], [1, .72], [1, 1], [.66, 1], [.29, 1], [0, 1], [0, .64], [0, .3]]
    .map(([x, y]) => ({ x: x * width, y: y * height }))
  const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  const jagged = (a: Point, b: Point, steps: number, amplitude: number): Point[] => {
    const length = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length
    return Array.from({ length: steps + 1 }, (_, i) => {
      const p = between(a, b, i / steps), offset = i === 0 || i === steps ? 0 : (random() - .5) * amplitude
      return { x: p.x + nx * offset, y: p.y + ny * offset }
    })
  }
  const inners: Point[][] = [], outers: Point[][] = [], rings: Point[][] = []
  const cracks: Point[][] = [], facets: Facet[] = []
  for (const end of perimeter) {
    const r = unit * (.075 + random() * .045), distance = Math.hypot(end.x - center.x, end.y - center.y)
    const joint = between(center, end, r / distance)
    inners.push(jagged(center, joint, 4, unit * .012))
    outers.push(jagged(joint, end, 10, unit * .028))
    cracks.push([...inners.at(-1)!, ...outers.at(-1)!.slice(1)])
  }
  for (let i = 0; i < perimeter.length; i++) {
    const next = (i + 1) % perimeter.length
    rings.push(jagged(outers[i][0], outers[next][0], 4, unit * .016))
    cracks.push(rings[i])
    for (const radius of [.028, .052, .18, .34]) {
      const a = between(center, perimeter[i], unit * radius / Math.hypot(perimeter[i].x - center.x, perimeter[i].y - center.y))
      const b = between(center, perimeter[next], unit * radius * (.88 + random() * .24) / Math.hypot(perimeter[next].x - center.x, perimeter[next].y - center.y))
      // Outer rings have gaps: glass fractures branch rather than forming a grid.
      if (radius < .06 || random() > .28) cracks.push(jagged(a, b, 5, unit * .013))
    }
    for (let branch = 0; branch < 4; branch++) {
      const start = outers[i][2 + branch * 2], direction = Math.atan2(perimeter[i].y - center.y, perimeter[i].x - center.x)
      const angle = direction + (branch % 2 ? 1 : -1) * (.35 + random() * .65), length = unit * (.045 + random() * .16)
      const end = { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length }
      const fork = jagged(start, end, 7, unit * .014)
      cracks.push(fork)
      if (branch % 2 === 0) {
        const tip = fork[4], bend = angle + .7
        cracks.push(jagged(tip, { x: tip.x + Math.cos(bend) * length * .45, y: tip.y + Math.sin(bend) * length * .45 }, 4, unit * .008))
      }
    }
  }
  const facet = (points: Point[], inner: boolean) => facets.push({ points, inner,
    center: { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length } })
  for (let i = 0; i < perimeter.length; i++) {
    const next = (i + 1) % perimeter.length
    facet([...inners[i], ...rings[i].slice(1), ...inners[next].slice(0, -1).reverse()], true)
    facet([...outers[i], ...outers[next].slice().reverse(), ...rings[i].slice(1, -1).reverse()], false)
  }
  const surface = document.createElement('canvas'), dpr = Math.min(devicePixelRatio || 1, 1.5)
  surface.width = Math.round(width * dpr); surface.height = Math.round(height * dpr)
  const c = surface.getContext('2d')!; c.scale(dpr, dpr)
  const path = new Path2D()
  for (const line of cracks) {
    path.moveTo(line[0].x, line[0].y)
    for (const p of line.slice(1)) path.lineTo(p.x, p.y)
  }
  c.lineJoin = 'miter'; c.lineCap = 'butt'
  // A dark fissure beside a sharp, cold highlight reads as a broken surface.
  c.strokeStyle = '#000c'; c.lineWidth = 3.4; c.stroke(path)
  c.save(); c.translate(-.8, -.5); c.strokeStyle = '#ecf4f7dd'; c.lineWidth = 1.05; c.stroke(path); c.restore()
  c.save(); c.translate(.8, .4); c.strokeStyle = '#8cbccc65'; c.lineWidth = .65; c.stroke(path); c.restore()
  c.strokeStyle = '#ffffff88'; c.lineWidth = .45; c.stroke(path)
  for (let i = 0; i < 85; i++) {
    const angle = random() * Math.PI * 2, r = unit * .065 * random() ** 1.6, length = 2 + random() * 11
    const p = { x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r }
    c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + Math.cos(angle) * length, p.y + Math.sin(angle) * length)
    c.strokeStyle = i % 3 ? '#e9f3f9a6' : '#000d'; c.lineWidth = i % 3 ? .7 : 2; c.stroke()
  }
  c.beginPath()
  for (let i = 0; i <= 16; i++) {
    const angle = i * Math.PI * 2 / 16, r = unit * (.006 + random() * .005)
    const p = { x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r }
    if (!i) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y)
  }
  c.closePath(); c.fillStyle = '#020308'; c.fill(); c.strokeStyle = '#c9e0e0'; c.lineWidth = 1; c.stroke()
  const texture = surface.toDataURL()
  let pieces: { node: HTMLDivElement; facet: Facet; spin: number; delay: number }[] = []
  let container: HTMLElement | undefined
  return {
    mount(host: HTMLElement, snapshot: HTMLElement) {
      container = host; host.replaceChildren(); pieces = []
      for (const [i, facet] of facets.entries()) {
        const xs = facet.points.map(p => p.x), ys = facet.points.map(p => p.y)
        const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y
        const node = document.createElement('div'), content = document.createElement('div'), glass = new Image()
        node.className = 'ink-shard'; content.className = 'ink-shard-content'; glass.className = 'ink-glass-surface'
        Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`,
          transformOrigin: `${facet.center.x - x}px ${facet.center.y - y}px`,
          clipPath: `polygon(${facet.points.map(p => `${(p.x - x) / w * 100}% ${(p.y - y) / h * 100}%`).join(',')})` })
        Object.assign(content.style, { left: `${-x}px`, top: `${-y}px`, width: `${width}px`, height: `${height}px` })
        glass.src = texture; glass.width = width; glass.height = height
        content.append(snapshot.cloneNode(true), glass); node.append(content); host.append(node)
        pieces.push({ node, facet, spin: (i % 2 ? 1 : -1) * (8 + random() * 23), delay: facet.inner ? 0 : random() * .09 })
      }
    },
    update(seconds: number) {
      if (seconds >= END) { if (pieces.length) container?.replaceChildren(); pieces = []; return }
      for (const { node, facet, spin, delay } of pieces) {
        const p = Math.max(0, Math.min(1, (seconds - RELEASE - delay) / (END - RELEASE - delay)))
        const separate = smooth(p / .28), fall = p ** 2.2
        const dx = facet.center.x - center.x, dy = facet.center.y - center.y, distance = Math.max(1, Math.hypot(dx, dy))
        const spread = separate * (facet.inner ? 5 : 2) + fall * unit * (facet.inner ? .38 : .22)
        const x = dx / distance * spread, y = dy / distance * spread + fall * height * .85
        node.style.transform = `translate3d(${x}px,${y}px,${-fall * (facet.inner ? 280 : 180)}px) rotate(${spin * fall}deg) rotateX(${fall * spin * 1.3}deg) rotateY(${-fall * spin}deg)`
        node.style.opacity = String(1 - smooth((p - .56) / .4))
      }
    },
    draw(c: CanvasRenderingContext2D, seconds: number) {
      if (seconds < 3.17 || seconds > IMPACT + .22) return
      c.save()
      if (seconds < IMPACT) {
        c.globalAlpha = smooth((seconds - 3.17) / .18) * .28; c.drawImage(surface, 0, 0, width, height)
      } else {
        const light = c.createRadialGradient(center.x, center.y, 0, center.x, center.y, unit * .13)
        light.addColorStop(0, '#dceeff9c'); light.addColorStop(.15, '#c5dcf52c'); light.addColorStop(1, 'transparent')
        c.globalAlpha = 1 - smooth((seconds - IMPACT) / .22); c.fillStyle = light
        c.fillRect(center.x - unit * .13, center.y - unit * .13, unit * .26, unit * .26)
      }
      c.restore()
    },
  }
}
