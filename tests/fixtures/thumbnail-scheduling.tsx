import '../../src/content'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { SigilThumb, setDesignLookup } from '../../src/ui/sigil/render'

let child=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:0}).doc,version=0
const nested=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.7,rot:0,did:1}).doc
const bottom=addShape(emptyDoc(),'square',{cx:0,cy:0,R:.8,rot:0}).doc
setDesignLookup(id=>id==='d1'?child:undefined,()=>String(version))
function Fixture(){
 const [revision,setRevision]=useState(0),[hidden,setHidden]=useState(false)
 return <div>
  <button onClick={()=>setHidden(true)}>隐藏重复预览</button>
  <button onClick={()=>{child=addShape(child,'circle',{cx:.25,cy:0,r:.3}).doc;version++;setRevision(revision+1)}}>修改引用图稿</button>
  <div data-scroll style={{height:400,overflow:'auto',width:320}}>
   <div data-tile="first" style={{height:100,display:hidden?'none':undefined}}><SigilThumb doc={nested} size={80} drawingVersion={String(version)}/></div>
   <div data-tile="second" style={{height:100}}><SigilThumb doc={nested} size={80} drawingVersion={String(version)}/></div>
   <div style={{height:1400}}/>
   <div data-tile="bottom" style={{height:100}}><SigilThumb doc={bottom} size={80}/></div>
  </div>
 </div>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
