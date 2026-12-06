import { afterEach,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { getLocale,setLocale } from '../src/i18n'
import { mechanismReferences } from '../src/ui/codex/mechanismReference'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { referenceTargetForTerm,topicForTerm } from '../src/ui/codex/wikiReference'
import { GLOSSARY } from '../src/ui/kit/glossary'
import { game } from '../src/ui/runtime'

const before=game.state,locale=getLocale()
afterEach(()=>{game.state=before;game.invalidate();setLocale(locale);vi.restoreAllMocks()})
function allCapabilities() {
  game.state=new Game().state;game.state.ward=6;game.state.flags.ending=1
  game.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
  game.state.namedDiscoveries=Object.fromEntries(R.named.all().map(n=>[n.id,1]))
  for(const r of R.rules.all())game.state.rules[r.id]='mastered'
  for(const node of R.nodes.all())if(node.unlock&&!node.unlock.startsWith('r.'))game.state.flags[node.unlock]=1
  game.invalidate()
}
it('resolves every definition to a real article and every detailed anchor to its matching mechanism',()=>{
  allCapabilities()
  for(const term of GLOSSARY){
    const target=referenceTargetForTerm(term.id),entry=WIKI_ENTRIES.find(e=>e.id===target.id)
    expect(entry,term.id).toBeDefined()
    expect(target.section || target.term,term.id).toBeTruthy()
    if(target.section)expect(entry!.sections.some(s=>s.id===target.section||s.blocks.some(b=>b.kind==='reference'&&mechanismReferences(b.source).some(e=>e.id===target.section))),term.id).toBe(true)
  }
  for(const id of ['coating','paintQuota','paint.core','paint.score'])expect(topicForTerm(id)).toBe('coating')
  expect(referenceTargetForTerm('circum')).toEqual({id:'law-reference',section:'rule-st.circum'})
})
