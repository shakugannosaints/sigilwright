import {afterAll,beforeAll,it,expect,vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {emptySpatialDoc} from '../src/core/spatial/types'
import * as drawing from '../src/core/spatial/drawing'
import {captureShare} from '../src/ui/share/source'
let ui:typeof import('../src/ui/store'),render:typeof import('../src/ui/sigil/render'),album:typeof import('../src/ui/album/AlbumArtwork')
beforeAll(async()=>{vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{},removeItem:()=>{}});ui=await import('../src/ui/store');render=await import('../src/ui/sigil/render');album=await import('../src/ui/album/AlbumArtwork')})
afterAll(()=>vi.unstubAllGlobals())
it('does not even read geometry or mount artwork preparation when previews are off',()=>{
  ui.useUI.setState(s=>({settings:{...s.settings,sigilPreviews:false}}))
  const doc=emptySpatialDoc();Object.defineProperty(doc,'spatial',{get(){throw Error('disabled preview read geometry')}})
  expect(renderToStaticMarkup(<render.SigilThumb doc={doc} size={46}/>)).toContain('data-sigil-preview="disabled"')
  expect(renderToStaticMarkup(<album.AlbumArtworkImage doc={doc} name="test" version="1"/>)).toContain('data-sigil-preview="disabled"')
})
it('captures share dependencies lazily but prepares the same full artwork on explicit export',()=>{
  const g=new Game(),id=g.createDesign('Space',emptySpatialDoc()),spy=vi.spyOn(drawing,'spatialDrawing')
  const source=captureShare(g.state,{designId:id})
  expect(spy).not.toHaveBeenCalled();expect(source.bundle.designs).toHaveLength(1)
  expect(source.art.plan.definitions.length).toBeGreaterThan(0);expect(spy).toHaveBeenCalledTimes(1)
  expect(source.art).toBe(source.art);expect(spy).toHaveBeenCalledTimes(1);spy.mockRestore()
})
