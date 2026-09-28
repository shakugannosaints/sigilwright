/** Generic ID-keyed registry. Content modules register definitions; core systems look them up by ID. */
export class Registry<T extends { id: string }> {
  private items = new Map<string, T>()
  private list: T[] = []
  constructor(readonly kind: string) {}

  register(def: T): T {
    if (this.items.has(def.id)) throw new Error(`[registry] duplicate ${this.kind} id: ${def.id}`)
    this.items.set(def.id, def)
    this.list.push(def)
    return def
  }
  get(id: string): T | undefined {
    return this.items.get(id)
  }
  must(id: string): T {
    const d = this.items.get(id)
    if (!d) throw new Error(`[registry] unknown ${this.kind}: ${id}`)
    return d
  }
  has(id: string): boolean {
    return this.items.has(id)
  }
  all(): readonly T[] {
    return this.list
  }
  ids(): string[] {
    return this.list.map(d => d.id)
  }
}
