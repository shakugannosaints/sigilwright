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
