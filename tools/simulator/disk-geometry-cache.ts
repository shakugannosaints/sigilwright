import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

export type Interstice = { sides: number; vertices: { x: number; y: number }[]; center: { x: number; y: number }; r: number; lines: string[] }
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const MAX_FILE_BYTES = 32 * 1024 * 1024
// JSON's ordinary encoding loses signed zero. Preserve the exact geometric facts.
export const geometryJSON = (value: unknown) => JSON.stringify(value, (_key, v) =>
  typeof v === 'number' && Object.is(v, -0) ? { $number: '-0' } : v)
const parse = (text: string) => JSON.parse(text, (_key, v) => v && typeof v === 'object' && v.$number === '-0' ? -0 : v)
const vector = (v: { x: number; y: number }) => v && Number.isFinite(v.x) && Number.isFinite(v.y)
const valid = (rows: Interstice[]): boolean => Array.isArray(rows) && rows.every(p => p && Number.isInteger(p.sides) && p.sides >= 3
  && Array.isArray(p.vertices) && p.vertices.length === p.sides && p.vertices.every(vector) && vector(p.center)
  && Number.isFinite(p.r) && p.r >= 0 && Array.isArray(p.lines) && p.lines.every(id => typeof id === 'string'))

/** Optional CLI-only store of pure geometric facts. Corrupt/missing data always
 * falls back to the full evaluator; no game state, prices or decisions are stored. */
export class GeometryDiskCache {
  readonly directory: string
  readonly stats = { hits: 0, misses: 0, corruptions: 0, ioErrors: 0, writes: 0, skippedLarge: 0, readBytes: 0, writtenBytes: 0 }
  private serial = 0
  constructor(root: string, readonly epoch: string) {
    if (!/^[0-9a-f]{64}$/.test(epoch)) throw Error('Invalid geometry cache epoch')
    this.directory = resolve(root, epoch)
    try { mkdirSync(this.directory, { recursive: true }) } catch { this.stats.ioErrors++ }
  }
  get(key: string): Interstice[] | undefined {
    const keyHash = hash(key), file = resolve(this.directory, `${keyHash}.json`)
    try {
      if (statSync(file).size > MAX_FILE_BYTES) { this.stats.corruptions++; return }
      const bytes = readFileSync(file), record = JSON.parse(bytes.toString('utf8'))
      if (record.epoch !== this.epoch || record.keyHash !== keyHash || typeof record.payload !== 'string'
        || record.payloadHash !== hash(record.payload)) { this.stats.corruptions++; return }
      const value = parse(record.payload)
      if (!valid(value)) { this.stats.corruptions++; return }
      this.stats.hits++; this.stats.readBytes += bytes.length
      return value
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') this.stats.misses++
      else if (error instanceof SyntaxError) this.stats.corruptions++
      else this.stats.ioErrors++
    }
  }
  put(key: string, value: Interstice[]): void {
    if (!valid(value)) return
    const payload = geometryJSON(value), keyHash = hash(key)
    const bytes = JSON.stringify({ epoch: this.epoch, keyHash, payloadHash: hash(payload), payload })
    const size = Buffer.byteLength(bytes)
    if (size > MAX_FILE_BYTES) { this.stats.skippedLarge++; return }
    const file = resolve(this.directory, `${keyHash}.json`), temporary = `${file}.${process.pid}.${this.serial++}.tmp`
    try {
      writeFileSync(temporary, bytes)
      // One complete record becomes visible atomically, including concurrent runs.
      renameSync(temporary, file)
      this.stats.writes++; this.stats.writtenBytes += size
    } catch {
      this.stats.ioErrors++
      try { unlinkSync(temporary) } catch { /* Only our own temporary record. */ }
    }
  }
}
