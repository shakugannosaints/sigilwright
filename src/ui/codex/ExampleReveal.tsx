import { useId, useState, type ReactNode } from 'react'
import { t } from '../../i18n'

/** The factory runs only after an explicit disclosure; closing unmounts its work. */
export function ExampleReveal({ id, children, searchText, label }: { id: string; children: () => ReactNode; searchText?: string; label?: string }) {
  const [open, setOpen] = useState(false), body = useId()
  return <details className="wiki-example-reveal" data-wiki-reveal={id} data-wiki-search-text={searchText} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-controls={body}>{label ?? t(open ? 'wiki.example.hide' : 'wiki.example.show')}</summary>
    {open && <div id={body} className="wiki-example-content">{children()}</div>}
  </details>
}
