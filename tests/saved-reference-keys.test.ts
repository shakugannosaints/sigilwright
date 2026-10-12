import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'

afterEach(() => vi.restoreAllMocks())
function setup() {
  const g=new Game(), a=g.createDesign('a',emptyDoc()), b=g.createDesign('b',emptyDoc())
  const root=g.createDesign('root',addShape(emptyDoc(),'sub',{did:Number(a.slice(1)),cx:0,cy:0,r:.5,rot:0}).doc)
  return {g,a,b,root}
}
it('does not rescan an unchanged saved body and invalidates transitive revisions', () => {
  const {g,a,b,root}=setup(),doc=g.state.designs[root].doc,first=g.referencedDesignKey(doc)
  const get=vi.spyOn(R.primitives,'get')
  expect(g.referencedDesignKey(doc)).toBe(first);expect(get).not.toHaveBeenCalled()
  g.saveDesign(a,addShape(emptyDoc(),'sub',{did:Number(b.slice(1)),cx:0,cy:0,r:.5,rot:0}).doc)
  expect(g.referencedDesignKey(doc)).toContain(`${b}:`);expect(get).toHaveBeenCalled()
  g.state.designs[b].unresolved=true;g.state.designs[b].rev++;g.invalidate()
  expect(g.referencedDesignKey(doc)).toContain(`${b}:${g.state.designs[b].rev}:unsolved`)
})
it('reads mutable draft roots on every call, including guide status and deletion', () => {
  const {g,a,b}=setup(),draft=addShape(emptyDoc(),'sub',{did:Number(a.slice(1)),cx:0,cy:0,r:.5,rot:0}).doc
  expect(g.referencedDesignKey(draft)).toBe(`${a}:${g.state.designs[a].rev}`)
  draft.shapes[0].p.did=Number(b.slice(1));expect(g.referencedDesignKey(draft)).toBe(`${b}:${g.state.designs[b].rev}`)
  draft.shapes[0].guide=true;expect(g.referencedDesignKey(draft)).toBe('')
  draft.shapes[0].guide=false;delete g.state.designs[b];g.invalidate();expect(g.referencedDesignKey(draft)).toBe(`${b}:missing`)
})
it('rejects old owner memo entries and same-revision replaced bodies', () => {
  const {g,a,b,root}=setup(),doc=g.state.designs[root].doc
  const first=g.referencedDesignKey(doc)
  g.state=deserialize(serialize(g.state));g.invalidate()
  const current=g.state.designs[root].doc
  current.shapes[0].p.did=Number(b.slice(1))
  expect(g.referencedDesignKey(current)).toBe(`${b}:${g.state.designs[b].rev}`)
  expect(g.referencedDesignKey(doc)).toBe(first)
  g.state.designs[root].doc=addShape(emptyDoc(),'sub',{did:Number(a.slice(1)),cx:0,cy:0,r:.5,rot:0}).doc
  g.invalidate();expect(g.referencedDesignKey(g.state.designs[root].doc)).toBe(`${a}:${g.state.designs[a].rev}`)
})
it('tracks an in-place saved edit when its revision is advanced and handles cycles finitely', () => {
  const {g,a,b,root}=setup(),doc=g.state.designs[root].doc
  g.referencedDesignKey(doc)
  doc.shapes[0].p.did=Number(b.slice(1));g.state.designs[root].rev++;g.invalidate()
  expect(g.referencedDesignKey(doc)).toBe(`${b}:${g.state.designs[b].rev}`)
  g.saveDesign(b,addShape(emptyDoc(),'sub',{did:Number(root.slice(1)),cx:0,cy:0,r:.5,rot:0}).doc)
  expect(g.referencedDesignKey(doc).split(',')).toEqual([`${b}:${g.state.designs[b].rev}`,`${root}:${g.state.designs[root].rev}`].sort())
  expect(g.referencedDesignKey(g.state.designs[a].doc)).toBe('')
})

it('invalidates transitive closure for an owner or library replacement with matching scalar revisions', () => {
  const {g,a,b,root}=setup(),doc=g.state.designs[root].doc
  expect(g.referencedDesignKey(doc)).not.toContain(`${b}:`)
  const before=g.state
  g.state=deserialize(serialize(before))
  g.state.designs[a].doc=addShape(emptyDoc(),'sub',{did:Number(b.slice(1)),cx:0,cy:0,r:.5,rot:0}).doc
  g.invalidate()
  expect(g.referencedDesignKey(g.state.designs[root].doc)).toContain(`${b}:`)
  g.state.designs={...g.state.designs,[a]:{...g.state.designs[a],doc:emptyDoc()}}
  g.invalidate()
  expect(g.referencedDesignKey(g.state.designs[root].doc)).not.toContain(`${b}:`)
})
