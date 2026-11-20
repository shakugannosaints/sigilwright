import type { NestedUse } from './nested'

export interface PaintPath {
  d: string; fade: { from: number; to: number } | null; ink?: string; opacity?: number; width?: number; dash?: number[]; fill?: string; scalingStroke?: boolean
  /** Pigment layers inherit their host's stroke width and depth opacity. */
  relativeStyle?: boolean
}
export interface PaintDefinition {
  key: string; depth: number; paths: PaintPath[]; areas?: {d:string;color?:string;opacity?:number}[]; extent: number; children: NestedUse[]
  /** Absolute layer opacity for the exhibited root. Embedded drawings inherit their depth opacity. */
  areaOpacity?: number
}
export interface PaintJunctions { xy: Float64Array; strong: Uint8Array }
export interface PaintPlan { roots: NestedUse[]; definitions: PaintDefinition[]; junctions?: PaintJunctions; cacheKey?: string }
export interface PaintView { width: number; height: number; ox: number; oy: number; ppu: number; dpr: number }

/** Screen-space markers share the SVG fallback's exact locations and cell policy. */
export function junctionPaths(points: PaintJunctions, view: PaintView): [string, string] {
  const paths: [string[], string[]] = [[], []]
  const dense = points.strong.length > 2000
  const cells = new Map<string, { x: number; y: number; strong: boolean }>()
  const dot = (x: number, y: number, strong: boolean) => {
    const r = strong ? 2.2 : 1.5
    paths[strong ? 1 : 0].push(`M${(x - r).toFixed(2)},${y.toFixed(2)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`)
  }
  for (let i = 0; i < points.strong.length; i++) {
    const x = view.ox + points.xy[2 * i] * view.ppu, y = view.oy - points.xy[2 * i + 1] * view.ppu
    const strong = points.strong[i] !== 0
    if (x < -3 || y < -3 || x > view.width + 3 || y > view.height + 3) continue
    if (!dense) dot(x, y, strong)
    else {
      const key = `${Math.floor(x / 3)},${Math.floor(y / 3)}`
      if (!cells.has(key) || (strong && !cells.get(key)!.strong)) cells.set(key, { x, y, strong })
    }
  }
  for (const { x, y, strong } of cells.values()) dot(x, y, strong)
  return [paths[0].join(''), paths[1].join('')]
}
export interface PaintTile { x: number; y: number; width: number; height: number; pixelsW: number; pixelsH: number }
export interface Transform { a: number; b: number; x: number; y: number; w?: number }
export const IDENTITY: Transform = { a: 1, b: 0, x: 0, y: 0 }
export const TILE_SIZE = 512
// Each complete frame <= 16 MiB decoded; at most previous + replacement exist.
export const MAX_FRAME_PIXELS = 4 * 1024 * 1024
export const SMALL_VECTOR_PATHS = 1200

export function compose(t: Transform, n: NestedUse): Transform {
  const a = n.r * Math.cos(n.rot), b = n.r * Math.sin(n.rot)
  const tw = t.w ?? 1, w = tw * (n.w ?? 1)
  return { a: t.a * a - tw * t.b * b, b: t.b * a + tw * t.a * b,
    x: t.x + t.a * n.c.x - tw * t.b * n.c.y, y: t.y + t.b * n.c.x + tw * t.a * n.c.y,
    ...(w === -1 ? { w: -1 } : {}) }
}

/** Saturating DAG count: never expand millions of instances to choose a mode. */
export function expandedPaths(plan: PaintPlan, limit = SMALL_VECTOR_PATHS): number {
  const defs = new Map(plan.definitions.map(d => [d.key, d])), memo = new Map<string, number>()
  const count = (key: string): number => {
    const hit = memo.get(key)
    if (hit !== undefined) return hit
    const d = defs.get(key)
    if (!d) return 0
    let n = d.paths.length + (d.areas?.length ?? 0)
    for (const c of d.children) { n += count(c.ref); if (n > limit) break }
    n = Math.min(limit + 1, n); memo.set(key, n); return n
  }
  let n = 0
  for (const r of plan.roots) { n += count(r.ref); if (n > limit) return limit + 1 }
  return n
}

export function tileLayout(view: PaintView) {
  const width = Math.max(1, view.width), height = Math.max(1, view.height)
  let ratio = Math.min(2, Math.max(.25, view.dpr || 1), Math.sqrt(MAX_FRAME_PIXELS / (width * height)))
  let pw = Math.ceil(width * ratio), ph = Math.ceil(height * ratio)
  // Rounding up both axes must fit too, including sub-1 DPR at huge viewports.
  while (pw * ph > MAX_FRAME_PIXELS) { ratio *= .999; pw = Math.ceil(width * ratio); ph = Math.ceil(height * ratio) }
  const tiles: PaintTile[] = []
  for (let y = 0; y < ph; y += TILE_SIZE) for (let x = 0; x < pw; x += TILE_SIZE) {
    const w = Math.min(TILE_SIZE, pw - x), h = Math.min(TILE_SIZE, ph - y)
    tiles.push({ x: x / ratio, y: y / ratio, width: w / ratio, height: h / ratio, pixelsW: w, pixelsH: h })
  }
  const dist = (t: PaintTile) => (t.x + t.width / 2 - width / 2) ** 2 + (t.y + t.height / 2 - height / 2) ** 2
  tiles.sort((a, b) => dist(a) - dist(b))
  return { tiles, ratio, pixels: pw * ph }
}

/** Conservative disk bound includes children and stroke padding; no LOD culling. */
export function intersectsTile(t: Transform, extent: number, view: PaintView, tile: PaintTile, padding = 3): boolean {
  const x = view.ox + view.ppu * t.x, y = view.oy - view.ppu * t.y
  const r = view.ppu * Math.hypot(t.a, t.b) * extent + padding
  return x + r >= tile.x && x - r <= tile.x + tile.width && y + r >= tile.y && y - r <= tile.y + tile.height
}

export interface PaintStats {
  paths: number; culled: number; tiles: number; pixels: number; ms: number
  /** Newly compiled scene paths; screen-space junction markers are view dependent. */
  compiledPaths?: number
  deliveryMs?: number; yieldMs?: number; firstTileMs?: number
  backend?: 'canvas' | 'webgl2' | 'cache'; drawCalls?: number; gpuMs?: number; overviewPaths?: number; firstContentMs?: number
  batchWaitMs?: number; batchSubmitMs?: number; frameWaits?: number; taskWaits?: number
  fallbackReason?: string
}
export interface PaintRequest { plan: PaintPlan; view: PaintView; ink: string; opacity: number; stroke: number; backend?: 'canvas' | 'webgl2' }
/** Plans are immutable scenes. Camera-only jobs refer to the last uploaded scene. */
export interface TileRequest extends Omit<PaintRequest, 'plan'> { kind: 'render'; id: number; sceneId: number; plan?: PaintPlan; transport?: 'bitmap' | 'surface'; surface?: number; previousSurface?: number; cacheKey?: string; cached?: { bitmap: ImageBitmap; stats: PaintStats } }
export type TileMessage = TileRequest | { kind: 'cancel'; id: number }
  | { kind: 'surface'; id: number; canvas: OffscreenCanvas }
  | { kind: 'release'; id: number }
  | { kind: 'dispose'; id: number }
export type TileResponse = { kind: 'tile'; id: number; tile: PaintTile; blob: Blob }
  | { kind: 'tile'; id: number; tile: PaintTile; bitmap: ImageBitmap }
  | { kind: 'presented'; id: number; tile: PaintTile; stage?: 'overview' | 'complete' }
  | { kind: 'disposed'; id: number }
  | { kind: 'cache'; id: number; key: string; bitmap: ImageBitmap; stats: PaintStats }
  | { kind: 'done'; id: number; stats: PaintStats }
  | { kind: 'error'; id: number; message: string }
