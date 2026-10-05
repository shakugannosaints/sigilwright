import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { economicPreview } from '../sigil/economicPreview'
import type { SigilDoc } from '../../core/sigil/types'

self.onmessage = ({ data }: MessageEvent<{ snapshot: string; doc: SigilDoc; id?: string }>) => {
  try { self.postMessage({ economy: economicPreview(new Game(deserialize(data.snapshot)), data.doc, data.id) }) }
  catch { self.postMessage({ error: true }) }
}
