type WheelInput = Pick<WheelEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'deltaX' | 'deltaY' | 'deltaMode'>
  & { wheelDeltaY?: number }

/** Normalize mouse wheels and trackpads for every zoomable view. */
export function wheelGesture(e: WheelInput, height: number, zoomOnWheel = false) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1
  const { deltaX, deltaY, wheelDeltaY } = e
  // WheelEvent has no device type. Preserve panning when the browser provides
  // a horizontal component, fractional pixels or a partial legacy wheel tick.
  const precise = e.deltaMode === 0 && (!Number.isInteger(deltaY) || !!(wheelDeltaY && wheelDeltaY % 120))
  return {
    zoom: e.ctrlKey || e.metaKey || (zoomOnWheel && !e.shiftKey && deltaX === 0 && deltaY !== 0 && !precise),
    dx: (e.shiftKey ? deltaY || deltaX : deltaX) * unit,
    dy: (e.shiftKey ? 0 : deltaY) * unit,
    delta: deltaY * unit,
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
