import { Unzlib } from 'fflate'

/** Storage envelopes are bounded before allocating or parsing their decoded contents. */
export const SAVE_TEXT_LIMIT = 32 * 1024 * 1024
export const SYNCHRONOUS_SAVE_LIMIT = 1024 * 1024
export function checkSaveText(raw: string, limit = SAVE_TEXT_LIMIT): void {
  if (typeof raw !== 'string' || raw.length > limit) throw new Error('save data exceeds loading limit')
}
export function decodeSaveBytes(bytes: Uint8Array, limit = SAVE_TEXT_LIMIT): Uint8Array {
  if (bytes.byteLength > SAVE_TEXT_LIMIT) throw new Error('compressed save exceeds loading limit')
  let length = 0
  const chunks: Uint8Array[] = []
  const decoder = new Unzlib(chunk => {
    length += chunk.length
    if (length > limit) throw new Error('decoded save exceeds loading limit')
    chunks.push(chunk)
  })
  // Limit how much a high-expansion compressed chunk can allocate before checking its output.
  for (let at = 0; at < bytes.length; at += 1024) decoder.push(bytes.subarray(at, at + 1024), at + 1024 >= bytes.length)
  const result = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) { result.set(chunk, at); at += chunk.length }
  return result
}
