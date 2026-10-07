import { describe, expect, it } from 'vitest'
import { strToU8, zlibSync } from 'fflate'
import { decodeSaveBytes, checkSaveText } from '../src/core/save/limits'
import { pack, unpack } from '../src/core/save/save'

describe('save loading allocation bounds', () => {
  it('rejects high-expansion streams while decoding instead of allocating their entire output', () => {
    const bytes = zlibSync(strToU8('x'.repeat(2_000_000)))
    expect(() => decodeSaveBytes(bytes, 4096)).toThrow('decoded save exceeds loading limit')
  })
  it('round trips multibyte data and chunk boundaries without changing the save format', () => {
    const text = '法阵与宇宙😀\n'.repeat(9000)
    expect(unpack('SW1.', pack('SW1.', text))).toBe(text)
    expect(() => unpack('SW1.', pack('SW1.', text), 1000)).toThrow('limit')
    expect(() => checkSaveText('x'.repeat(100), 99)).toThrow('limit')
  })
})
