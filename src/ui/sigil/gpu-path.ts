import type { PaintPlan } from './tile-plan'
import { SIGIL_APPEARANCE as A } from './appearance'

export const MAX_GPU_PIECES = 16
export interface StrokeGeometry { bounds: [number, number, number, number]; pieces: number[][] }
export interface GpuGeometry { indices: Map<string, number>; texture: Float32Array; width: number; height: number }

/** Admit the exact path grammar emitted by curvesPath: finite segments and full
 * circular subpaths. Unsupported SVG stays on Canvas; never partially parse it. */
export function gpuStroke(d: string): StrokeGeometry | undefined {
  const tokens = d.match(/[MLZa]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []
  if (tokens.join('').replace(/\s/g, '') !== d.replace(/[\s,]/g, '') || tokens.length > 256) return
  let at = 0, x = 0, y = 0, sx = 0, sy = 0, moved = false
  const pieces: number[][] = [], bounds: StrokeGeometry['bounds'] = [Infinity, Infinity, -Infinity, -Infinity]
  const point = (x: number, y: number, r = 0) => {
    bounds[0] = Math.min(bounds[0], x - r); bounds[1] = Math.min(bounds[1], y - r)
    bounds[2] = Math.max(bounds[2], x + r); bounds[3] = Math.max(bounds[3], y + r)
  }
  const number = () => {
    const n = Number(tokens[at++])
    if (!Number.isFinite(n) || Math.abs(n) > 4096) throw new Error('Unsupported GPU coordinate')
    return n
  }
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  const segment = (nx: number, ny: number) => {
    if (nx === x && ny === y) throw new Error('Unsupported degenerate GPU segment')
    pieces.push([x, y, nx, ny, 0, 0, 0, 0]); point(x, y); point(nx, ny)
    x = nx; y = ny
  }
  try {
    while (at < tokens.length) {
      const command = tokens[at++]
      if (command === 'M') { x = sx = number(); y = sy = number(); moved = true }
      else if (command === 'L' && moved) segment(number(), number())
      else if (command === 'Z' && moved) { if (x !== sx || y !== sy) segment(sx, sy) }
      else if (command === 'a' && moved) {
        const r = number(), ry = number(), rotation = number(), large = number(), sweep = number(), dx = number(), dy = number()
        if (!(r > 0) || !near(r, ry) || rotation !== 0 || large !== 1 || ![0, 1].includes(sweep) || !near(Math.abs(dx), 2 * r) || dy !== 0 || tokens[at++] !== 'a') return
        const r2 = number(), ry2 = number(), rot2 = number(), large2 = number(), sweep2 = number(), dx2 = number(), dy2 = number()
        if (!near(r, r2) || !near(r, ry2) || rot2 !== 0 || large2 !== 1 || sweep2 !== sweep || !near(dx2, -dx) || dy2 !== 0) return
        const cx = x + dx / 2
        pieces.push([cx, y, r, 0, 1, 0, 0, 0]); point(cx, y, r)
      } else return
      if (pieces.length > MAX_GPU_PIECES) return
    }
    return pieces.length ? { pieces, bounds } : { pieces, bounds: [0, 0, 0, 0] }
  } catch { return }
}

export function gpuColor(ink: string): [number, number, number, number] | undefined {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(ink)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map(x => x + x).join('') : hex[1]
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).concat(1) as [number, number, number, number]
  }
  const rgb = /^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(ink)
  if (rgb) {
    const values: [number, number, number, number] = [+rgb[1] / 255, +rgb[2] / 255, +rgb[3] / 255, rgb[4] === undefined ? 1 : +rgb[4]]
    if (values.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return values
  }
}

/** Small shared geometry texture; instance expansion remains a bounded stream. */
export function prepareGpuGeometry(plan: PaintPlan): GpuGeometry | undefined {
  const indices = new Map<string, number>(), shapes: StrokeGeometry[] = []
  for (const d of plan.definitions) {
    if (d.areas?.length) return
    for (const path of d.paths) {
      if (path.fill || path.dash?.length || path.scalingStroke) return
      if (path.ink && path.ink !== A.brass && !gpuColor(path.ink)) return
      // Canvas resolves custom fade stops only for six-digit opaque hex inks.
      // Preserve that existing behaviour for other CSS colours via fallback.
      if (path.fade && path.ink && path.ink !== A.brass && !/^#[\da-f]{6}$/i.test(path.ink)) return
      if (path.opacity !== undefined && (!Number.isFinite(path.opacity) || path.opacity < 0 || path.opacity > 1)) return
      if (path.width !== undefined && (!Number.isFinite(path.width) || path.width <= 0 || path.width > 10000)) return
      if (path.fade && (!Number.isFinite(path.fade.from) || !Number.isFinite(path.fade.to) || path.fade.from < 0 || path.fade.to <= path.fade.from)) return
      if (indices.has(path.d)) continue
      const shape = gpuStroke(path.d)
      if (!shape || shapes.length >= 1024) return
      indices.set(path.d, shapes.length); shapes.push(shape)
    }
  }
  const data = new Array<number>(shapes.length * 8).fill(0)
  for (const [i, shape] of shapes.entries()) {
    data.splice(i * 8, 8, ...shape.bounds, data.length / 4, shape.pieces.length, 0, 0)
    for (const piece of shape.pieces) data.push(...piece)
  }
  const width = 256, height = Math.max(1, Math.ceil(data.length / 4 / width)), texture = new Float32Array(width * height * 4)
  texture.set(data)
  return { indices, texture, width, height }
}
