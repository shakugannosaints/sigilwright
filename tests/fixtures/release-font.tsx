import { createRoot } from 'react-dom/client'
import { ReleaseNotes } from '../../src/ui/title/ReleaseNotes'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
createRoot(document.getElementById('root')!).render(<main style={{ height: '100vh', overflow: 'auto', padding: 20 }}><div style={{ maxWidth: 530 }}><ReleaseNotes /></div></main>)
