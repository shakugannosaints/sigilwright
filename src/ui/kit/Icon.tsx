import type { CSSProperties } from 'react'

/** 24×24 hairline icons, drawn to match the gold-ink geometry. */
const tri = (r: number, cx = 12, cy = 12.8) => {
  const p = [0, 1, 2].map(i => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}` })
  return `M${p[0]}L${p[1]}L${p[2]}Z`
}
const poly = (n: number, r: number, rot = -Math.PI / 2, cx = 12, cy = 12) =>
  'M' + Array.from({ length: n }, (_, i) => { const a = rot + (i * 2 * Math.PI) / n; return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}` }).join('L') + 'Z'
const star = (n: number, k: number, r: number) => {
  const pts = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [12 + r * Math.cos(a), 12 + r * Math.sin(a)] })
  let d = ''
  let i = 0
  for (let s = 0; s < n; s++) { const [x, y] = pts[i]; d += `${s ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`; i = (i + k) % n }
  return d + 'Z'
}
/** Hairline gear: `n` flat-topped teeth between radii `ri` and `ro`. */
const gear = (n: number, ri: number, ro: number) => {
  const pts: string[] = []
  const step = (2 * Math.PI) / n
  for (let i = 0; i < n; i++) {
    const c = -Math.PI / 2 + i * step
    // root → flank → tip → tip → flank, with tips slightly narrower than roots
    for (const [r, da] of [[ri, -0.5], [ro, -0.27], [ro, 0.27], [ri, 0.5]] as const) {
      const a = c + da * step
      pts.push(`${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`)
    }
  }
  return 'M' + pts.join('L') + 'Z'
}
const circ = (r: number, cx = 12, cy = 12) => `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`

const sampled = (f: (t: number) => [number, number], t0: number, t1: number, steps: number) =>
  'M' + Array.from({ length: steps + 1 }, (_, i) => { const [x, y] = f(t0 + ((t1 - t0) * i) / steps); return `${x.toFixed(2)},${y.toFixed(2)}` }).join('L')
const rose = (n: number, r: number) => { const k = n % 2 ? n : n / 2; return sampled(t => [12 + r * Math.cos(k * t) * Math.cos(t), 12 + r * Math.cos(k * t) * Math.sin(t)], 0, n % 2 ? Math.PI : 2 * Math.PI, 96) + 'Z' }
const hypo = (n: number, R: number) => { const r = R / n; return sampled(t => [12 + (R - r) * Math.cos(t - Math.PI / 2) + r * Math.cos(((R - r) / r) * t + Math.PI / 2), 12 + (R - r) * Math.sin(t - Math.PI / 2) - r * Math.sin(((R - r) / r) * t + Math.PI / 2)], 0, 2 * Math.PI, 90) }
const spiral = (R: number, q: number) => { const phi = (1 + Math.sqrt(5)) / 2, b = Math.log(phi) / (Math.PI / 2); return sampled(t => { const rr = R * Math.exp(-b * (q * Math.PI / 2 - t)); return [12 + rr * Math.cos(t), 12 + rr * Math.sin(t)] }, 0, (q * Math.PI) / 2, 80) }
const reuleaux = (r: number) => {
  const v = [0, 1, 2].map(i => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; return [12 + r * Math.cos(a), 12.8 + r * Math.sin(a)] })
  const w = r * Math.sqrt(3)
  return `M${v[0][0].toFixed(2)},${v[0][1].toFixed(2)}A${w.toFixed(2)},${w.toFixed(2)} 0 0,1 ${v[1][0].toFixed(2)},${v[1][1].toFixed(2)}A${w.toFixed(2)},${w.toFixed(2)} 0 0,1 ${v[2][0].toFixed(2)},${v[2][1].toFixed(2)}A${w.toFixed(2)},${w.toFixed(2)} 0 0,1 ${v[0][0].toFixed(2)},${v[0][1].toFixed(2)}Z`
}
const P: Record<string, string> = {
  bucket: 'M5 8l7-5 8 8-8 8-8-8ZM7 6l9 9M3 21h15M20 14c-2 3-2 4 0 5 2-1 2-2 0-5Z',
  brush: 'M14 4l6 3-8 10-4-3ZM8 14c-4 0-2 6-5 6 5 1 8-2 7-5',
  eyedropper: 'M14 3l7 7M12 5l7 7M15 8L5 18l-1 3 3-1L17 10M9 15l3 3',
  eraser: 'M3 14l9-10 9 8-8 9H9ZM7 10l9 8M13 21h8',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  scale: 'M4 14v6h6M14 4h6v6M4 20l6-6M20 4l-6 6M4 4h5v5H4Z',
  cube: 'M12 3l9 5v9l-9 5-9-5V8ZM3 8l9 5 9-5M12 13v9M12 3v10',
  plane: 'M3 15l7-9 11 3-7 9ZM12 3v18',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5ZM12 14v3',
  unlock: 'M7 10V7a5 5 0 0 1 9-3M5 10h14v11H5ZM12 14v3',
  globe: circ(9) + 'M3 12h18M12 3C6 8 6 16 12 21C18 16 18 8 12 3Z',
  grip: 'M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01',
  computer: 'M3 4.5h18v12H3ZM12 16.5v4M7.5 20.5h9',
  arc: 'M4.5,16.5A9.2,9.2 0 0,1 19.5,16.5M4.5,16.5v.01M19.5,16.5v.01',
  tangent: 'M3,12L21,6M3,12L21,18M4,10v4M13,12a4,4 0 1,0 8,0a4,4 0 1,0 -8,0',
  rose: rose(5, 8.8),
  cycloid: hypo(3, 9),
  spiral: spiral(9, 6),
  reuleaux: reuleaux(7.2),
  seal: circ(8.8) + poly(6, 5.2) + circ(1.6),
  ley: circ(9) + 'M4.2 15.2L19.8 8.8M8 4.6L15.6 19.6' + circ(1.3, 12, 12) + circ(1.3, 7.1, 14) + circ(1.3, 16.9, 10),
  album: 'M5 4.5h6.5v15H5ZM12.5 4.5H19v15h-6.5Z' + circ(1.8, 8.25, 9) + circ(1.8, 15.75, 9),
  itri: 'M12 3.5L18 19H6Z',
  concur: 'M3.5 7.5L20.5 16.5M3.5 16.5L20.5 7.5M12 3v18' + circ(1.6),
  yantra: circ(9.2) + 'M12 4.8L18.6 16H5.4ZM12 18.6L5.8 8.4h12.4Z' + circ(1.1),
  select: 'M6 4l11 7.2-5 1.1 3 5.6-2 1-3-5.6-4 3.2Z',
  circle: circ(7.5),
  tri: tri(8.6),
  square: poly(4, 8.8, -Math.PI / 4),
  hex: poly(6, 8.2),
  star: star(5, 2, 8.6),
  pent: poly(5, 8.6),
  sub: circ(8.8) + circ(5.2) + poly(3, 3.4, -Math.PI / 2, 12, 12.4),
  harmony: circ(8.8) + circ(8.8 / 1.618) + 'M12 3.2v1.6',
  pentad: poly(5, 8.6) + star(5, 2, 8.6),
  nest: circ(9) + circ(4, 12, 7.2) + circ(4, 8.1, 14) + circ(4, 15.9, 14),
  aether: poly(5, 4.2) + circ(8.8),
  segment: 'M5 18L19 6M5 18m-1.4 0a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0M19 6m-1.4 0a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0',
  ray: 'M5 18L20.5 5.5M5 18m-1.4 0a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0M16.5 5.2l4 .3-.4 4',
  circumcircle: tri(6.4, 12, 12.6) + circ(8.2, 12, 12.4).replace('M', 'M'),
  incircle: tri(9, 12, 13) + circ(4.4, 12, 13.2),
  ring: circ(4) + circ(6.5) + circ(9),
  ins: circ(9) + circ(6.2) + 'M12 1.2v2.2M12 20.6v2.2M1.2 12h2.2M20.6 12h2.2M10.4 9.6L12 7.4L13.6 9.6ZM10.4 14.4H13.6M12 14.4V16.4',
  inscribe: circ(8.6) + tri(8.2, 12, 12.2),
  rotate: 'M12 4a8 8 0 1 1-7.4 5M4.2 4.6l.4 4.5 4.4-.6M12 12m-1.4 0a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0',
  mirror: 'M12 3v18M9 6L4 18h5ZM15 6l5 12h-5Z',
  orbit: circ(3.6) + circ(3.6, 12, 8.4) + circ(3.6, 15.1, 10.2) + circ(3.6, 15.1, 13.8) + circ(3.6, 12, 15.6) + circ(3.6, 8.9, 13.8) + circ(3.6, 8.9, 10.2),
  guide: 'M3 12h3M9 12h2M13 12h2M18 12h3M12 3v3M12 9v2M12 13v2M12 18v3',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5.5M13.5 10.5v5.5',
  cleanup: 'M14 3l-4 8M8 10l7 3-3.5 8-7.5-3ZM7 15l4 1.5M6 17.5l4 1.5M16 19h4',
  undo: 'M9 7L5 11l4 4M5 11h9a5 5 0 0 1 0 10h-3',
  redo: 'M15 7l4 4-4 4M19 11h-9a5 5 0 0 0 0 10h3',
  save: 'M5 5h11l3 3v11H5ZM8 5v5h7V5M8 19v-5h8v5',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  snap: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 12m-2.2 0a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0',
  symbrush: circ(8.5) + 'M12 3.5v17M4.6 7.75l14.8 8.5M4.6 16.25l14.8-8.5',
  ink: 'M12 3c3 4.2 5.5 7.4 5.5 10.5A5.5 5.5 0 0 1 6.5 13.5C6.5 10.4 9 7.2 12 3Z',
  capacity: circ(8.5) + 'M12 7.5v9M7.5 12h9',
  slots: 'M4 6h6v5H4ZM14 6h6v5h-6ZM4 14h6v5H4ZM14 14h6v5h-6Z',
  condenser: 'M6 4h12l-4 7v6l-4 3v-9Z',
  altar: 'M5 20h14M7 20v-3h10v3M9 17v-5h6v5M12 12V9M12 4.5c1.5 1.7 1.5 3 0 4.5-1.5-1.5-1.5-2.8 0-4.5Z',
  amplifier: 'M3 12h4M17 12h4M7 7l10 5-10 5Z',
  splitter: 'M3 12h7M10 12l6-6h5M10 12l6 6h5',
  precision: circ(7) + 'M12 2v5M12 17v5M2 12h5M17 12h5',
  junction: 'M4 4l16 16M20 4L4 20M12 3v18' + circ(1.8),
  anchor: 'M12 5v15M8 9h8M5 14a7 7 0 0 0 14 0' + circ(1.8, 12, 4),
  vesica: circ(6, 9, 12) + circ(6, 15, 12),
  spokes: 'M12 12L12 3.5M12 12l7.4 4.25M12 12l-7.4 4.25' + circ(1.2),
  load: 'M4 16a8 8 0 0 1 16 0M12 16l4-5',
  symcap: star(8, 3, 8.8),
  settings: gear(8, 7, 9.3) + circ(3),
  blueprint: 'M4 6h5v4H4ZM15 14h5v4h-5ZM9 8h3v8h3',
  studio: circ(8) + tri(6.6, 12, 12.6),
  codex: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3ZM5 17a3 3 0 0 1 3-3h11M9 8h6',
  stars: 'M12 3l1.6 5.2L19 10l-5.4 1.8L12 17l-1.6-5.2L5 10l5.4-1.8Z' + 'M18.5 16.5l.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6Z',
  plus: 'M12 5v14M5 12h14',
  edit: 'M5 19l1-4L16 5l3 3L9 18ZM14 7l3 3',
  share: 'M8 12h8M14 8l4 4-4 4M4 5v14',
  heart: 'M12 19.5C7 15.6 4 12.8 4 9.4 4 7 5.8 5.2 8.1 5.2c1.6 0 3 .9 3.9 2.2.9-1.3 2.3-2.2 3.9-2.2C18.2 5.2 20 7 20 9.4c0 3.4-3 6.2-8 10.1Z',
  copy: 'M8 8h11v11H8ZM5 16V5h11',
  insert: circ(8.5) + 'M12 7v8.5M8.6 12.2l3.4 3.4 3.4-3.4',
  close: 'M6 6l12 12M18 6L6 18',
  pin: 'M8 3h8M9 3v6l-3 4v2h12v-2l-3-4V3M12 15v7',
  check: 'M5 12.5l4.5 4.5L19 7',
  folder: 'M2 6Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18ZM2 10H22',
  chevron: 'M9 6l6 6-6 6',
  deepen: 'M12 3l7 9-7 9-7-9z M9 13.5l3-3 3 3 M9 17l3-3 3 3',
  chevronDown: 'M6 9l6 6 6-6',
  chevronUp: 'M6 15l6-6 6 6',
  dial: circ(8.5) + 'M12 3.5V6M20.5 12H18M12 20.5V18M3.5 12H6M6 6l1.6 1.6M18 6l-1.6 1.6M12 12l3.6-4.6',
  cut: 'M3 12h6M15 12h6M10.5 16.5l3-9',
  goal: 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12Z' + circ(2),
  chevronRight: 'M9.5 6l6 6-6 6',
  chevronLeft: 'M14.5 6l-6 6 6 6',
  detach: 'M9 15l6-6M7 12l-2 2a3 3 0 0 0 4 4l2-2M17 12l2-2a3 3 0 0 0-4-4l-2 2',
  sigil: circ(8.5) + tri(7.4, 12, 12.4) + circ(3.4, 12, 12.6),
  play: 'M8 5l11 7-11 7Z',
  power: 'M12 3v9M7.4 5.8a8 8 0 1 0 9.2 0',
  reforge: 'M12 3l2.2 6.8H21l-5.5 4 2.1 6.7L12 16.4l-5.6 4.1 2.1-6.7L3 9.8h6.8Z',
  export: 'M12 4v11M8 8l4-4 4 4M5 15v5h14v-5',
  import: 'M12 15V4M8 11l4 4 4-4M5 15v5h14v-5',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  search: circ(6, 11, 11) + 'M15.5 15.5L20 20',
  duplicate: 'M9 9h10v10H9ZM5 15V5h10M14 12v4M12 14h4',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z' + circ(2.6),
  eyeOff: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z' + circ(2.6) + 'M3 3l18 18',
  moon: 'M18 14.5A7 7 0 0 1 9.5 6a7 7 0 1 0 8.5 8.5Z',
  command: 'M5 7l4 5-4 5M11 17h8',
  grid: 'M4 4h16v16H4ZM4 12h16M12 4v16',
  interstice: poly(3, 8.6, -Math.PI / 2) + poly(3, 8.6, Math.PI / 2),
  chamber: circ(8.6) + tri(4.6, 12, 12.6),
  chain: circ(9) + poly(3, 9, -Math.PI / 2) + circ(4.5) + poly(3, 4.5, Math.PI / 2),
  concord: circ(3.4, 12, 6.5) + circ(3.4, 6.8, 15.5) + circ(3.4, 17.2, 15.5),
  confluence: circ(6, 9, 12) + circ(6, 15, 12) + 'M6.4 12h.01M17.6 12h.01',
  fusion: circ(5.5, 8.5, 13) + circ(5.5, 15.5, 13) + 'M12 3.5v4M10 5.5h4',
  resonance: 'M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
  trial: 'M6 21V4M6 4h11l-2.5 4L17 12H6',
  ward: circ(9) + circ(6.2),
  crown: 'M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4L20 17ZM4 20h16',
  ascend: 'M12 20V6M7 11l5-5 5 5M4 20h16',
  forge: star(8, 3, 8.6),
}

export type IconName = keyof typeof P | string

export function Icon({ name, size = 18, stroke = 1.25, style, className }: { name: IconName; size?: number; stroke?: number; style?: CSSProperties; className?: string }) {
  const d = P[name] ?? P.sigil
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={style} className={className} aria-hidden>
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
