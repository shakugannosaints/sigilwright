import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Game } from '../src/core/economy/game'
import type { SigilDoc } from '../src/core/sigil/types'
import type { Design } from '../src/core/economy/types'
import { geometryCacheRecord } from '../src/ui/geometryCacheRecord'
import { canDrawMenuDoc, findMenuArtwork, keepMenuBitmap } from '../src/ui/title/menuArtwork'

vi.mock('../src/ui/geometryCacheRecord',()=>({geometryCacheRecord:vi.fn()}))
const circle={id:'s1',seq:1,prim:'circle',p:{cx:0,cy:0,r:.8}}
const design=(id:string,doc:SigilDoc):Design=>({id,name:id,doc,rev:1,created:100,updated:101,history:[]})
const small=design('d1',{shapes:[circle],nextSeq:2})
const nested=design('d2',{shapes:[{...circle,prim:'sub'}],nextSeq:2})
const owner=(...rows:Design[])=>({state:{designOrder:rows.map(d=>d.id),designs:Object.fromEntries(rows.map(d=>[d.id,d]))},designsKey:()=> 'd1:1,d2:1'}) as Game
const png='data:image/png;base64,iVBORw0KGgo='

describe('title artwork budget',()=>{
  beforeEach(()=>{vi.mocked(geometryCacheRecord).mockReset().mockResolvedValue(undefined)})
  it('never iterates a dense document or opens the cache for a light drawing',async()=>{
    const shapes=new Proxy(Array(755).fill(circle),{get(a,k,r){if(k!=='length')throw new Error('accessed a dense shape');return Reflect.get(a,k,r)}})
    expect(canDrawMenuDoc({shapes,nextSeq:756})).toBe(false)
    expect(await findMenuArtwork(owner(small),1,'default')).toEqual({design:small})
    expect(geometryCacheRecord).not.toHaveBeenCalled()
  })
  it('uses a finished bitmap only for the matching slot, revisions and skin',async()=>{
    keepMenuBitmap(2,nested,'brass',png,'d1:1,d2:1')
    const [key,record]=vi.mocked(geometryCacheRecord).mock.calls[0]
    vi.mocked(geometryCacheRecord).mockImplementation(async k=>k===key?record:undefined)
    expect(await findMenuArtwork(owner(nested),2,'brass')).toEqual({design:nested,href:png})
    expect(await findMenuArtwork(owner(nested),1,'brass')).toBeUndefined()
    expect(await findMenuArtwork(owner(nested),2,'blueprint')).toBeUndefined()
    expect(await findMenuArtwork(owner({...nested,rev:2}),2,'brass')).toBeUndefined()
    const changed=owner(nested);changed.designsKey=()=> 'd1:2,d2:1'
    expect(await findMenuArtwork(changed,2,'brass')).toBeUndefined()
  })
  it('can use a recent light work when a complex thumbnail is unavailable',async()=>{
    vi.mocked(geometryCacheRecord).mockRejectedValue(new Error('cache unavailable'))
    expect(await findMenuArtwork(owner(small,nested),1,'default')).toEqual({design:small})
    expect(await findMenuArtwork(owner(nested),1,'default')).toBeUndefined()
  })
})
