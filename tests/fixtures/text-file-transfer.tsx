import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { game } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { Modals } from '../../src/ui/shell/Modals'
import { installDeviceWatch } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/mobile.css'

// Use a dedicated test origin. No game loop; only explicit save import/export writes storage.
const seeded = new Game()
const leaf = seeded.createDesign('文件测试子阵', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc)
const root = seeded.createDesign('文件测试主阵', addShape(emptyDoc(), 'sub', { did: Number(leaf.slice(1)), cx: 0, cy: 0, r: .5, rot: 0 }).doc)
const folder = seeded.createDesignFolder('文件测试套组')
seeded.moveDesign(root, folder)
game.state = seeded.state
game.invalidate('stats')
installDeviceWatch()

function Fixture() {
  useGameChange()
  const modal = useUI(s => s.setModal)
  const [download, setDownload] = useState({ filename: '', type: '', text: '' })
  useEffect(() => {
    const capture = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[download]')
      if (!link?.href.startsWith('blob:')) return
      // Inspect the actual download payload without preventing the browser download.
      void fetch(link.href).then(async response => setDownload({ filename: link.download, type: response.headers.get('content-type') ?? '', text: await response.text() }))
    }
    document.addEventListener('click', capture)
    return () => document.removeEventListener('click', capture)
  }, [])
  return <main className="app-root" style={{ padding: 12 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <button className="btn" onClick={() => modal({ kind: 'settings' })}>存档设置</button>
      <button className="btn" onClick={() => modal({ kind: 'share', designId: root })}>导出主阵</button>
      <button className="btn" onClick={() => modal({ kind: 'share-folder', folderId: folder })}>导出套组</button>
      <button className="btn" onClick={() => modal({ kind: 'import-design' })}>导入阵图</button>
    </div>
    <pre data-testid="transfer-state" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify({
      designs: game.state.designOrder.map(id => ({ id, name: game.state.designs[id].name, children: game.state.designs[id].doc.shapes.filter(s => s.prim === 'sub').map(s => `d${s.p.did}`) })),
      folders: game.state.designFolders,
    }, null, 2)}</pre>
    <textarea aria-label="下载内容" readOnly value={download.text} style={{ width: '100%', height: 80 }} />
    <p data-testid="download-info">{download.filename} · {download.type}</p>
    <Modals />
  </main>
}
const appRoot = createRoot(document.getElementById('root')!)
appRoot.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => appRoot.unmount())
