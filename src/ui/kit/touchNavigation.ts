interface Contact { pointerId: number; clientX: number; clientY: number; isPrimary?: boolean }

/** A two-finger sequence remains navigation until every contact has lifted. */
export class TouchNavigation<V> {
  readonly points = new Map<number, { x: number; y: number }>()
  active = false
  start?: { view: V; x: number; y: number; distance: number }
  down(e: Contact, view: V): boolean {
    if (e.isPrimary && this.points.size) this.cancel()
    this.points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.points.size === 2 && !this.active) {
      this.active = true
      this.start = { view, ...this.measure()! }
      return true
    }
    return false
  }
  move(e: Contact) {
    if (this.points.has(e.pointerId)) this.points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    return this.active && this.points.size === 2 ? this.measure() : undefined
  }
  up(id: number) { this.points.delete(id); if (!this.points.size) this.cancel() }
  cancel() { this.points.clear(); this.active = false; this.start = undefined }
  private measure() {
    const [a, b] = this.points.values()
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) } : undefined
  }
}
