import '../content'
import { Game } from '../core/economy/game'
import { deserialize, serialize, unpack } from '../core/save/save'
import { saveHeader } from '../core/save/slots'

const worker = self as unknown as { onmessage: (e: MessageEvent<{ id: number; raw: string }>) => void; postMessage(value: unknown): void }
worker.onmessage = ({ data }) => {
  try {
    // Constructor repairs are also legacy work and must finish before the UI adopts the save.
    const raw = data.raw.trim().startsWith('SW1.') ? unpack('SW1.', data.raw) : data.raw
    saveHeader(raw)
    const state = new Game(deserialize(raw)).state
    worker.postMessage({ id: data.id, raw: serialize(state) })
  } catch (error) { worker.postMessage({ id: data.id, error: String(error) }) }
}
