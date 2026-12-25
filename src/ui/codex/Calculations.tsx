import { useUI } from '../store'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { t, useLocale } from '../../i18n'
import { GlossaryText } from '../kit/Tip'
import { glossaryTermForLabel } from '../kit/glossary'
import { glossaryAvailable } from '../kit/contentVisibility'
import { game } from '../runtime'
import { Icon } from '../kit/Icon'
import { usePageSearchSource } from '../kit/PageSearch'
import { WIKI_ENTRIES, WIKI_GROUPS, type WikiBlock } from './wikiCatalog'
import { searchWiki, wikiBlockText, wikiEntryText, wikiText, wikiCommands, wikiGlossary } from './wikiText'
import './wiki.css'
import { useGameChange } from '../store'
import { calculationText } from '../kit/calculations'
import { openWiki, useWikiReference, definitionTargetForTerm, referenceTargetForTerm, topicForTerm } from './wikiReference'
import { useReadingZoom } from '../kit/readingZoom'
import { mechanismReferences, fusionRecipeRows, paintProgressRows, paintBranchRows } from './mechanismReference'
import { WikiExample } from './WikiExample'
import { LeySpellcraftExample } from './LeySpellcraftExample'
import { exampleForRule,exampleForTool,referenceExamples } from './referenceExamples'
import { selectWikiArticle, wikiContextMenu } from './wikiCopy'
import { Recommendation } from './Recommendation'
import { ExampleReveal } from './ExampleReveal'
import { WikiCode } from './WikiCode'
import { focusWikiSearch } from './wikiSearch'

function CodeExample({ value }: { value: string }) {
  return <WikiCode value={value}/>
}
function Block({ block }: { block: WikiBlock }) {
  switch (block.kind) {
    case 'text': return <p data-wiki-passage={block.key} tabIndex={-1}><GlossaryText>{wikiBlockText(block)}</GlossaryText></p>
    case 'note': return <aside className="wiki-note" data-wiki-passage={block.key} tabIndex={-1}><Icon name="codex" size={15} /><p><GlossaryText>{wikiBlockText(block)}</GlossaryText></p></aside>
    case 'formula': return <pre className="wiki-formula" data-wiki-passage={block.key} tabIndex={0}>{wikiBlockText(block)}</pre>
    case 'calculation': return <div className="wiki-calculation" data-wiki-passage={'calc-' + block.id} tabIndex={-1}><p><GlossaryText>{wikiBlockText(block)}</GlossaryText></p></div>
    case 'code': return <ExampleReveal id="console" searchText={block.value}>{()=> <CodeExample value={block.value}/>}</ExampleReveal>
    case 'steps': return <ol className="wiki-steps">{block.items.map(key => <li key={key}><GlossaryText>{wikiText(key)}</GlossaryText></li>)}</ol>
    case 'table': return <div className="wiki-table-wrap" tabIndex={0}><table className="wiki-table">
      <thead><tr>{block.headers.map(key => <th key={key} scope="col">{wikiText(key)}</th>)}</tr></thead>
      <tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((key, j) => <td key={key}>{j === 0 ? <strong>{wikiText(key)}</strong> : <GlossaryText>{wikiText(key)}</GlossaryText>}</td>)}</tr>)}</tbody>
    </table></div>
    case 'commands': return <div className="wiki-table-wrap" tabIndex={0}><table className="wiki-table wiki-commands">
      <thead><tr><th scope="col">{t('wiki.ui.command')}</th><th scope="col">{t('wiki.ui.syntax')}</th></tr></thead>
      <tbody>{wikiCommands().map(command => <tr key={command.id} id={`wiki-${command.id}`} tabIndex={-1}><td><code>{command.verbs[0]}</code>
        {command.verbs.length > 1 && <span className="wiki-alias mono">{command.verbs.slice(1).join(' / ')}</span>}</td>
        <td><code>{command.syntax}</code><p>{t(command.descKey)}</p></td></tr>)}</tbody>
    </table></div>
    case 'glossary': return <div className="wiki-definitions">{wikiGlossary(block.ids).map(entry => <section key={entry.id} className="wiki-definition">
      <h3 className="serif" tabIndex={-1} id={`wiki-term-${entry.id}`}>{entry.name}</h3>
      <p><GlossaryText exclude={[entry.id]}>{entry.body}</GlossaryText></p>
      {!block.ids && calculationText(entry.id) && <div className="wiki-calculation"><p><GlossaryText exclude={[entry.id]}>{calculationText(entry.id)}</GlossaryText></p></div>}
      {!block.ids && (definitionTargetForTerm(entry.id).id !== 'term-index' || topicForTerm(entry.id) !== 'term-index') &&
        <button className="btn ghost sm" onClick={() => {
          const definition = definitionTargetForTerm(entry.id)
          openWiki(definition.id === 'term-index' ? referenceTargetForTerm(entry.id) : definition)
        }}>{t('wiki.ui.mechanism')}</button>}
    </section>)}</div>
    case 'reference': return <div className="wiki-definitions">{mechanismReferences(block.source).map(item=><section key={item.id} className="wiki-definition">
      <h3 className="serif" tabIndex={-1} id={'wiki-'+item.id}>{item.name}</h3>
      <p><GlossaryText>{item.description}</GlossaryText></p>
      {item.facts.map((fact,i)=><p key={i} className="dim"><GlossaryText>{fact}</GlossaryText></p>)}
      {item.related?.map(target=><button key={target.section??target.id} className="btn ghost sm" onClick={()=>openWiki(target)}>{t('wiki.ui.mechanism')} · {t('rule.'+target.section?.replace('rule-',''))}</button>)}
      {item.available!==false&&item.id.startsWith('rule-')&&exampleForRule(item.id.slice(5))&&<WikiExample id={exampleForRule(item.id.slice(5))!.id} code={value=><CodeExample value={value}/>}/>}
      {item.id.startsWith('tool-')&&exampleForTool(item.id.slice(5))&&<WikiExample id={exampleForTool(item.id.slice(5))!} code={value=><CodeExample value={value}/>}/>}
      {item.available!==false&&referenceExamples().filter(e=>item.id==='named-'+e.named||e.leyRules?.some(r=>item.id==='ley-'+r)||item.id==='ley-named-'+e.leyNamed).map(e=><WikiExample key={e.id} id={e.id} code={value=><CodeExample value={value}/>}/>)}
    </section>)}</div>
    case 'example': return <WikiExample id={block.id} code={value=><CodeExample value={value}/>}/>
    case 'leySpellcraft': return <LeySpellcraftExample id={block.id}/>
    case 'recommendation': return <Recommendation />
    case 'recipes': case 'paintProgress': case 'paintBranches': {
      const headers=block.kind==='paintBranches'?['wiki.coating.branches.star','wiki.coating.branches.stage','wiki.coating.branches.effect','wiki.coating.branches.requires']:block.kind==='recipes'?['wiki.catalog.recipes.input','wiki.catalog.recipes.output','wiki.catalog.recipes.ability']:['wiki.coating.progress.stage','wiki.coating.progress.level','wiki.coating.progress.source','wiki.coating.progress.fusion','wiki.coating.progress.reference']
      const rows=block.kind==='paintBranches'?paintBranchRows():block.kind==='recipes'?fusionRecipeRows():paintProgressRows()
      return <div className="wiki-table-wrap" tabIndex={0}><table className="wiki-table"><thead><tr>{headers.map(k=><th key={k} scope="col">{t(k)}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
    }
  }
}

/** A catalog, full-text index and one readable article; entries are presentation only. */
const READING_POSITION_KEY = 'sigilwright.library.position'

function readPosition(): { id: string; top: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(READING_POSITION_KEY) ?? 'null')
    if (saved && WIKI_ENTRIES.some(entry => entry.id === saved.id) && Number.isFinite(saved.top) && saved.top >= 0) {
      return { id: saved.id, top: saved.top }
    }
  } catch { /* Storage may be unavailable or contain an older value. */ }
  return { id: 'orientation', top: 0 }
}

function savePosition(id: string, top: number) {
  if (id === 'context') return
  try { localStorage.setItem(READING_POSITION_KEY, JSON.stringify({ id, top })) }
  catch { /* Reading still works when storage is unavailable. */ }
}

export function Calculations() {
  const reading = useReadingZoom('page.library')
  const catalogReading = useReadingZoom('panel.library.catalog')
  const locale = useLocale()
  const progress = useGameChange()
  const nf = useUI(s => s.settings.numberFormat)
  const { target, detail, nonce } = useWikiReference()
  const [lastPosition] = useState(readPosition)
  const [selected, setSelected] = useState(lastPosition.id)
  const mountedEntry = useRef<string | undefined>(undefined)
  const [query, setQuery] = useState('')
  const [catalogOpen, setCatalogOpen] = useState(false)
  const catalogVisible = catalogOpen || !!query.trim()
  const reader = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null)
  const searchCleanup = useRef<(() => void) | undefined>(undefined)
  const clearSearch = useCallback(() => { searchCleanup.current?.(); searchCleanup.current = undefined }, [])
  useEffect(() => clearSearch, [clearSearch, locale])
  const entry = selected === 'context' && detail
    ? { id: 'context', group: 'start', title: 'wiki.ui.context', intro: 'wiki.ui.contextIntro', sections: [], related: detail.related ?? ['term-index', 'terms'] }
    : WIKI_ENTRIES.find(e => e.id === selected) ?? WIKI_ENTRIES[0]
  useLayoutEffect(() => {
    const element = reader.current
    if (!element || mountedEntry.current === entry.id) return
    const hasTarget = !!useWikiReference.getState().target
    const restoring = mountedEntry.current === undefined && !hasTarget
    mountedEntry.current = entry.id
    element.scrollTop = restoring ? lastPosition.top : 0
    if (!hasTarget) savePosition(entry.id, element.scrollTop)
  }, [entry.id, lastPosition])
  const group = WIKI_GROUPS.find(g => g.id === entry.group)!
  const matches = useMemo(() => searchWiki(query), [query, locale, progress, nf])
  const exact = query.trim() ? glossaryTermForLabel(query.trim().normalize('NFKC')) : undefined
  const exactTerm = exact && glossaryAvailable(game, exact) ? exact : undefined
  const navigate = useCallback((id: string) => {
    clearSearch()
    useWikiReference.setState({ target: undefined })
    setSelected(id); setCatalogOpen(false)
    requestAnimationFrame(() => { reader.current?.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }) })
  }, [clearSearch])
  useEffect(() => {
    if (!target) return
    setQuery(''); setCatalogOpen(false)
    // A large article can commit after multiple animation frames. Keep the
    // target until its article is mounted, then locate the actual DOM anchor.
    if (selected !== target.id) { setSelected(target.id); return }
    const frame = requestAnimationFrame(() => {
      if (useWikiReference.getState().nonce !== nonce) return
      clearSearch()
      const article = reader.current?.querySelector<HTMLElement>('.wiki-article')
      const anchor = (id: string) => article?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
      const term = target.term ? anchor(`wiki-term-${target.term}`) : null
      const section = target.section ? (anchor(`wiki-${target.section}`) ?? anchor(`wiki-${target.id}-${target.section}`)
        ?? article?.querySelector<HTMLElement>(`[data-wiki-passage="${CSS.escape(target.section)}"]`)) : null
      const destination = term || section
      const scope = destination?.closest<HTMLElement>('.wiki-definition, .wiki-section') ?? article
      if (target.search && reader.current && scope) searchCleanup.current = focusWikiSearch(reader.current, scope, target.search)
      if (!searchCleanup.current) {
        if (destination) { destination.scrollIntoView({ block: 'start' }); destination.focus({ preventScroll: true }) }
        else { reader.current?.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }) }
      }
      if (reader.current) savePosition(selected, reader.current.scrollTop)
      useWikiReference.setState({ target: undefined })
    })
    return () => { cancelAnimationFrame(frame) }
  }, [target, nonce, selected, clearSearch])
  const source = useMemo(() => ({ view: 'library' as const, scope: 'library', title: t('wiki.ui.title'),
    items: [...WIKI_ENTRIES.map(e => ({ id: `wiki:${e.id}`, label: wikiText(e.title), detail: wikiText(WIKI_GROUPS.find(g => g.id === e.group)!.title),
      text: wikiEntryText(e), select: (search?: string) => openWiki({ id: e.id, search }) })),
      ...wikiGlossary().map(term => ({ id: `wiki:term:${term.id}`, label: term.name, detail: t('wiki.term-index.title'),
        text: `${term.body} ${calculationText(term.id) ?? ''}`, select: (search?: string) => openWiki({ id: 'term-index', term: term.id, search }) }))],
  }), [locale, navigate, progress])
  usePageSearchSource(source)
  return <div className="wiki-library" onContextMenu={wikiContextMenu} onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !(event.target as Element).closest('input, textarea, [contenteditable]')) {
      const article = reader.current?.querySelector<HTMLElement>('.wiki-article')
      if (article) { event.preventDefault(); selectWikiArticle(article) }
    }
  }}>
    <aside className="wiki-sidebar" data-open={catalogVisible}>
      <div className="wiki-search"><Icon name="search" size={15} /><input type="search" value={query} maxLength={160}
        aria-label={t('wiki.ui.search')} placeholder={t('wiki.ui.search')} onChange={e => setQuery(e.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && query.trim() && (exactTerm || matches[0])) {
            event.preventDefault()
            openWiki(exactTerm ? definitionTargetForTerm(exactTerm.id) : { id: matches[0].id, search: query })
          }
        }} />
        {query && <button type="button" className="btn ghost icon" aria-label={t('wiki.ui.clear')} onClick={() => setQuery('')}><Icon name="close" size={13} /></button>}</div>
      <div className="wiki-library-tools"><button type="button" className="wiki-recommend-entry" aria-label={t('recommend.title')} onClick={() => { setQuery(''); navigate('recommendation') }} data-recommend-entry><Icon name="studio" size={16} /><span>{t('recommend.entry')}</span></button>
      <button type="button" className="wiki-catalog-toggle" aria-expanded={catalogVisible} aria-controls="wiki-catalog" onClick={() => {
        if (query.trim()) setQuery('')
        setCatalogOpen(!catalogVisible)
      }}>
        <Icon name="album" size={15} />{t('wiki.ui.catalog')}<Icon name={catalogVisible ? 'chevronUp' : 'chevronDown'} size={13} /></button></div>
      <nav id="wiki-catalog" className="wiki-catalog" aria-label={t('wiki.ui.catalog')} {...catalogReading}>
        {detail && !query.trim() && <button type="button" className={`wiki-nav-entry ${entry.id === 'context' ? 'on' : ''}`} onClick={() => navigate('context')}>{t('wiki.ui.context')}</button>}
        {query.trim() ? <div className="wiki-search-results"><div className="wiki-nav-caption mono" role="status">{t('wiki.ui.count', { count: Number(!!exactTerm) + matches.length })}</div>
          {exactTerm && <button type="button" className="wiki-nav-entry" data-wiki-result-term={exactTerm.id}
            onClick={() => openWiki(definitionTargetForTerm(exactTerm.id))}>{exactTerm.name}<span>{t('wiki.term-index.title')}</span></button>}
          {matches.length ? matches.map(e => <button type="button" key={e.id} className={`wiki-nav-entry ${entry.id === e.id ? 'on' : ''}`} aria-current={entry.id === e.id ? 'page' : undefined}
            data-wiki-result={e.id}
            onClick={() => openWiki({ id: e.id, search: query })}>{wikiText(e.title)}<span>{wikiText(WIKI_GROUPS.find(g => g.id === e.group)!.title)}</span></button>)
            : !exactTerm && <p className="wiki-empty">{t('wiki.ui.empty')}</p>}</div>
          : WIKI_GROUPS.map((g, index) => <section key={g.id} className="wiki-nav-group"><h2><span className="mono">{String(index + 1).padStart(2, '0')}</span><Icon name={g.icon} size={13} />{wikiText(g.title)}</h2>
            {WIKI_ENTRIES.filter(e => e.group === g.id).map(e => <button type="button" key={e.id} className={`wiki-nav-entry ${entry.id === e.id ? 'on' : ''}`}
              data-wiki-entry={e.id} aria-current={entry.id === e.id ? 'page' : undefined} onClick={() => navigate(e.id)}>{wikiText(e.title)}</button>)}
          </section>)}
      </nav>
    </aside>
    <div className="wiki-reader" ref={reader} {...reading} onScroll={event => {
      if (!useWikiReference.getState().target) savePosition(entry.id, event.currentTarget.scrollTop)
    }}>
      <article className={`wiki-article ${entry.id === 'recommendation' ? 'wiki-recommend-article' : ''}`} data-selectable-text id={`calculation-${entry.id}`}>
        <div className="wiki-breadcrumb"><button type="button" onClick={() => navigate('orientation')}>{t('wiki.ui.title')}</button><span>/</span><span>{wikiText(group.title)}</span></div>
        <header className="wiki-article-head"><div className="wiki-entry-mark mono"><Icon name={group.icon} size={14} />{t('wiki.ui.reference')}</div>
          <h1 ref={heading} tabIndex={-1} className="serif">{entry.id === 'context' ? detail?.title : wikiText(entry.title)}</h1><p><GlossaryText>{wikiText(entry.intro)}</GlossaryText></p></header>
        {entry.id === 'context' && <div className="wiki-section wiki-context">{detail?.content}</div>}
        {entry.sections.length > 0 && <nav className="wiki-toc" aria-label={t('wiki.ui.contents')}><span>{t('wiki.ui.contents')}</span>
          {entry.sections.map(section => <a key={section.id} href={`#wiki-${entry.id}-${section.id}`} onClick={event => {
            event.preventDefault(); clearSearch(); const target = document.getElementById(`wiki-${entry.id}-${section.id}`)
            target?.scrollIntoView({ block: 'start', behavior: 'auto' }); target?.focus({ preventScroll: true })
          }}>{wikiText(section.title)}</a>)}</nav>}
        {entry.sections.map((section, index) => <section key={`${entry.id}:${section.id}`} className="wiki-section">
          <h2 className="serif" id={`wiki-${entry.id}-${section.id}`} tabIndex={-1}><span className="mono">{String(index + 1).padStart(2, '0')}</span>{wikiText(section.title)}</h2>
          {section.blocks.map((block, i) => <Block key={i} block={block} />)}</section>)}
        <footer className="wiki-related"><h2 className="eyebrow">{t('wiki.ui.related')}</h2><div>{entry.related.map(id => {
          const related = WIKI_ENTRIES.find(e => e.id === id)!
          return <button type="button" key={id} className="btn ghost sm" onClick={() => navigate(id)}>{wikiText(related.title)}<Icon name="chevronRight" size={12} /></button>
        })}</div><p>{t('wiki.ui.tip')}</p></footer>
      </article>
    </div>
  </div>
}
