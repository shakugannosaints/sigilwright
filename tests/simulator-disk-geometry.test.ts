import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, sep } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { GeometryDiskCache, type Interstice } from '../tools/simulator/disk-geometry-cache'
import { clearGeometryCache, configureGeometryDiskCache, geometryCacheReport, memoizedInterstices } from '../tools/simulator/geometry-cache'
import { buildFeatures } from '../src/core/sigil/features'
import { defaultContext } from '../src/core/sigil/analyze'
import { fireStack } from '../tools/simulator/growth-designs'
import { referenceInterstices } from './reference/interstices'

const base = existsSync('F:/temp/codex') ? 'F:/temp/codex' : tmpdir()
mkdirSync(base, { recursive: true })
const root = mkdtempSync(resolve(base, 'sigilwright-geometry-cache-'))
const epoch = 'a'.repeat(64), hash = (text: string) => createHash('sha256').update(text).digest('hex')
const triangle: Interstice[] = [{ sides: 3, vertices: [{ x: -0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }],
  center: { x: 1/3, y: 1/3 }, r: .5, lines: ['甲', 'b', 'c'] }]
afterAll(() => {
  configureGeometryDiskCache(); clearGeometryCache()
  if (!resolve(root).startsWith(`${resolve(base)}${sep}sigilwright-geometry-cache-`)) throw Error('Unexpected test cleanup path')
  rmSync(root, { recursive: true, force: true })
})

describe('shared pure-geometry cache', () => {
  it('retains exact vectors and signed zero across independent instances', () => {
    const first = new GeometryDiskCache(resolve(root,'exact'), epoch)
    first.put('triangle', triangle)
    const next = new GeometryDiskCache(resolve(root,'exact'), epoch), returned = next.get('triangle')!
    expect(returned).toEqual(triangle); expect(Object.is(returned[0].vertices[0].x,-0)).toBe(true)
    returned[0].vertices[0].x=100;returned[0].lines.push('changed')
    expect(next.get('triangle')).toEqual(triangle)
    expect(next.stats.hits).toBe(2)
  })
  it('isolates source epochs and refuses path-like epochs', () => {
    const a = new GeometryDiskCache(resolve(root,'epoch'), epoch)
    a.put('x',triangle)
    expect(new GeometryDiskCache(resolve(root,'epoch'),'b'.repeat(64)).get('x')).toBeUndefined()
    expect(()=>new GeometryDiskCache(root,'../other')).toThrow('Invalid geometry cache epoch')
  })
  it('rejects damaged payloads and records without the matching fact key', () => {
    const store = new GeometryDiskCache(resolve(root,'corrupt'),epoch), file=resolve(store.directory,`${hash('x')}.json`)
    store.put('x',triangle)
    const record=JSON.parse(readFileSync(file,'utf8'));record.payload+=' '
    writeFileSync(file,JSON.stringify(record))
    expect(store.get('x')).toBeUndefined()
    store.put('x',triangle)
    writeFileSync(resolve(store.directory,`${hash('y')}.json`),readFileSync(file))
    expect(store.get('y')).toBeUndefined();expect(store.stats.corruptions).toBe(2)
  })
  it('rejects an internally checksummed record with invalid geometry', () => {
    const store=new GeometryDiskCache(resolve(root,'invalid'),epoch)
    store.put('x',triangle)
    const file=resolve(store.directory,`${hash('x')}.json`),record=JSON.parse(readFileSync(file,'utf8'))
    record.payload='[{"sides":3,"vertices":[],"center":{"x":null,"y":0},"r":1,"lines":[]}]'
    record.payloadHash=hash(record.payload);writeFileSync(file,JSON.stringify(record))
    expect(store.get('x')).toBeUndefined();expect(store.stats.corruptions).toBe(1)
  })
  it('keeps empty scans and atomic replacement as complete independent records', () => {
    const a=new GeometryDiskCache(resolve(root,'replace'),epoch),b=new GeometryDiskCache(resolve(root,'replace'),epoch)
    a.put('empty',[]);expect(b.get('empty')).toEqual([])
    a.put('same',triangle);b.put('same',triangle);expect(a.get('same')).toEqual(triangle)
    expect(readdirSync(a.directory).some(p=>p.endsWith('.tmp'))).toBe(false)
  })
  it('reuses a cold disk result and fully rescans damaged or changed facts', () => {
    configureGeometryDiskCache(resolve(root,'integrated'),epoch);clearGeometryCache()
    const f=buildFeatures(fireStack(3,.8,4,.94,.01),defaultContext({precision:.01}))
    const scan=vi.fn(referenceInterstices),expected=referenceInterstices(f,[3,4,6])
    expect(memoizedInterstices(f,[3,4,6],scan)).toEqual(expected);expect(scan).toHaveBeenCalledTimes(1)
    clearGeometryCache()
    const cached=memoizedInterstices(f,[3,4,6],scan);cached[0].vertices[0].x+=100
    expect(scan).toHaveBeenCalledTimes(1);expect(geometryCacheReport().disk?.hits).toBe(1)
    clearGeometryCache()
    const dir=geometryCacheReport().disk!.directory,file=readdirSync(dir).find(p=>p.endsWith('.json'))!
    writeFileSync(resolve(dir,file),'{')
    expect(memoizedInterstices(f,[3,4,6],scan)).toEqual(expected);expect(scan).toHaveBeenCalledTimes(2)
    f.points[0].p.x+=.01;clearGeometryCache()
    expect(memoizedInterstices(f,[3,4,6],scan)).toEqual(referenceInterstices(f,[3,4,6]));expect(scan).toHaveBeenCalledTimes(3)
    configureGeometryDiskCache();clearGeometryCache()
  })
})
