import { useId, useState, type ReactNode } from 'react'
import { t } from '../../i18n'

/** The factory runs only after an explicit disclosure; closing unmounts its work. */
export function ExampleReveal({ id, children }: { id: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false), body = useId()
  return <details className="wiki-example-reveal" data-wiki-reveal={id} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-controls={body}>{t(open ? 'wiki.example.hide' : 'wiki.example.show')}</summary>
    {open && <div id={body} className="wiki-example-content">{children()}</div>}
  </details>
}
