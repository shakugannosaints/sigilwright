/** Normalize mouse wheels and trackpads for every zoomable view. */
export function wheelGesture(e: Pick<WheelEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'deltaX' | 'deltaY' | 'deltaMode'>, height: number) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1
  return {
    zoom: e.ctrlKey || e.metaKey,
    dx: (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * unit,
    dy: (e.shiftKey ? 0 : e.deltaY) * unit,
    delta: e.deltaY * unit,
  }
}

export type ReadingZoom = Record<string, number>
export const READING_ZOOM_MIN = .75
export const READING_ZOOM_MAX = 1.75

export function normalizeReadingZoom(value: unknown): ReadingZoom {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([id, scale]) =>
    /^(page\.(title|library|album)|panel\.[\w.-]+|sheet\.[\w.-]+|dialog|projects)$/.test(id)
    && typeof scale === 'number' && Number.isFinite(scale)).map(([id, scale]) =>
    [id, Math.max(READING_ZOOM_MIN, Math.min(READING_ZOOM_MAX, scale as number))]))
}

export function readingZoomAfterWheel(scale: number, delta: number): number {
  return Math.round(Math.max(READING_ZOOM_MIN, Math.min(READING_ZOOM_MAX, scale * Math.exp(-delta * .0015))) * 1000) / 1000
}
