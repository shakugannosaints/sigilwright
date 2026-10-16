import { describe,expect,it } from 'vitest'
import '../src/content'
import { exportLeyLines,importLeyLines,LEY_SHARE_LINE_LIMIT } from '../src/core/ley/share'
import { pack,unpack } from '../src/core/save/save'

const lines=[{id:'private-node-related-id',a:{x:-.7,y:.12},b:{x:.63,y:-.32}},{id:'second',a:{x:0,y:-.4},b:{x:0,y:.8}}]
describe('geometry-only ley sharing',()=>{
  it('round-trips exact ordered coordinates without node identities, positions or drawings',()=>{
    const before=structuredClone(lines),code=exportLeyLines(lines)
    const data=JSON.parse(unpack('SWL1.',code))
    expect(data).toEqual({version:1,lines:lines.map(l=>({a:[l.a.x,l.a.y],b:[l.b.x,l.b.y]}))})
    const restored=importLeyLines(`  ${code}\n`)
    expect(restored.map(({a,b})=>({a,b}))).toEqual(lines.map(({a,b})=>({a,b})))
    expect(new Set(restored.map(l=>l.id)).size).toBe(2)
    expect(unpack('SWL1.',code)).not.toContain('private-node')
    expect(lines).toEqual(before)
  })
  it('rejects invalid envelopes, degenerate/outside lines and oversized decoded input',()=>{
    for(const data of [null,{}, {version:2,lines:[]},{version:1,lines:{}},{version:1,lines:[{a:[0,0],b:[0,0]}]},{version:1,lines:[{a:[2,0],b:[0,0]}]},{version:1,lines:[{a:['0',0],b:[.5,0]}]},{version:1,lines:Array(LEY_SHARE_LINE_LIMIT+1).fill({a:[0,0],b:[.5,0]})}])
      expect(()=>importLeyLines(pack('SWL1.',JSON.stringify(data)))).toThrow()
    expect(()=>importLeyLines(pack('SWL1.',' '.repeat(130*1024)))).toThrow()
    expect(()=>importLeyLines('SW1.wrong-format')).toThrow()
    expect(importLeyLines(exportLeyLines([]))).toEqual([])
  })
})
