import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { codeHash, transliterate, type InscriptionContext } from '../src/core/sigil/inscription'
import { ELEMENTS, type AnalyzeContext, type SigilDoc } from '../src/core/sigil/types'
import { designP } from '../src/core/economy/game'
import { exportDesign, importDesign } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'

const B = BAL.inscription
const INS = (slots = 36, cap = 3): InscriptionContext => ({ slots, cap, a: B.a, p: B.p, capRatio: B.capRatio })
const BASE = defaultContext({ wardTier: 6, capacity: 2000, precision: 0.005, symCap: 40 })
const ctxWith = (ins?: InscriptionContext, over: Partial<AnalyzeContext> = {}): AnalyzeContext => ({ ...BASE, ins, ...over })
const ids = (text: string) => transliterate(text).map(t => t.glyph ?? '·')
const seed = (): SigilDoc => R.named.get('named.hexagram')!.sample!()
const withIns = (doc: SigilDoc, text: string): SigilDoc => ({ ...doc, ins: { text } })

describe('R11 inscription · script', () => {
  it('registers 8 houses × 3 glyphs covering the 24-letter Latin alphabet', () => {
    expect(R.houses.all().length).toBe(8)
    expect(R.glyphs.all().length).toBe(24)
    const letters = R.glyphs.all().flatMap(g => [...g.latin]).sort().join('')
    expect(letters).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
    const digits = R.glyphs.all().flatMap(g => g.digits ?? []).sort()
    expect(digits).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
  it('reads Latin text case-insensitively, with I/J and U/V shared and accents folded', () => {
    expect(ids('Sigil')).toEqual(['g.aether.2', 'g.earth.2', 'g.earth.0', 'g.earth.2', 'g.wind.1'])
    expect(ids('j')).toEqual(ids('I'))
    expect(ids('v')).toEqual(ids('u'))
    expect(ids('é')).toEqual(ids('E'))
  })
  it('turns spaces and punctuation into single word dividers', () => {
    expect(ids('ab,  c!')).toEqual(['g.fire.0', 'g.fire.1', '·', 'g.fire.2'])
    expect(ids('  a  ')).toEqual(['g.fire.0'])
    expect(ids('炎，潮。')).toEqual([ids('炎')[0], '·', ids('潮')[0]])
  })
  it('maps every other character by a stable code-point hash', () => {
    expect(codeHash(0x4f60)).toBe(codeHash(0x4f60))
    const a = ids('你好星辰')
    expect(a.every(x => x.startsWith('g.'))).toBe(true)
    expect(ids('你好星辰')).toEqual(a)
    expect(new Set(ids('天地玄黄宇宙洪荒日月盈昃辰宿列张')).size).toBeGreaterThan(6)
  })
})

describe('R11 inscription · effects', () => {
  const a0 = analyze(seed(), ctxWith(INS()))
  const elems = ELEMENTS.filter(e => a0.output[e] > 0)
  const present = R.houses.all().find(h => h.target.kind === 'element' && h.target.elements.some(e => elems.includes(e)))!
  const absent = R.houses.all().find(h => h.target.kind === 'element' && !h.target.elements.some(e => elems.includes(e)))!
  const letter = (house: string, mode = 0) => R.glyphs.all().find(g => g.house === house && g.mode === mode)!.latin[0]

  it('changes nothing while locked', () => {
    const a = analyze(withIns(seed(), 'abcabc'), ctxWith(undefined))
    expect(a.ins).toBeUndefined()
    expect(a.total).toBeCloseTo(a0.total, 9)
  })
  it('strengthens a house the design has, by 1 + a·s^p', () => {
    const a = analyze(withIns(seed(), letter(present.id).repeat(6)), ctxWith(INS()))
    const h = a.ins!.houses.find(x => x.house === present.id)!
    expect(h.applies).toBe(true)
    expect(h.eff).toBeCloseTo(1 + B.a * 6 ** B.p, 9)
    expect(a.total).toBeGreaterThan(a0.total)
    // P stays geometric.
    expect(designP(a)).toBeCloseTo(designP(a0), 9)
  })
  it('leaves houses with nothing to act on inert', () => {
    const a = analyze(withIns(seed(), letter(absent.id).repeat(6)), ctxWith(INS()))
    expect(a.ins!.houses.find(x => x.house === absent.id)!.applies).toBe(false)
    expect(a.total).toBeCloseTo(a0.total, 9)
  })
  it('counts only as many glyphs as there are slots, and caps each house', () => {
    const a = analyze(withIns(seed(), letter(present.id).repeat(30)), ctxWith(INS(6, 1.2)))
    expect(a.ins!.counted).toBe(6)
    expect(a.ins!.written).toBe(30)
    expect(a.ins!.houses[0].eff).toBeCloseTo(1.2, 9)
  })
  it('the balance house raises capacity (and so η) only through the inscription', () => {
    const tight = ctxWith(INS(), { capacity: a0.load / 2 })
    const plain = analyze(seed(), tight)
    const a = analyze(withIns(seed(), 'XYZXYZ'), tight)
    expect(a.capacity).toBeGreaterThan(plain.capacity)
    expect(a.eta).toBeGreaterThan(plain.eta)
    expect(designP(a)).toBeCloseTo(designP(plain), 9)
  })
  it('grammar is discovered by writing it, and acts once mastered', () => {
    expect(a0.symmetry.n).toBeGreaterThanOrEqual(2)
    const n = a0.symmetry.n
    const phrase = letter(present.id, 0) + letter(present.id, 2)
    const text = phrase.repeat(n)
    const unknownCtx = ctxWith(INS(), { ruleState: id => (id.startsWith('ins.') ? 'unknown' : 'mastered') })
    const u = analyze(withIns(seed(), text), unknownCtx)
    expect(u.unknown).toContain('ins.period')
    expect(u.ins!.grammar).toBe(1)
    const m = analyze(withIns(seed(), text), ctxWith(INS()))
    expect(m.unknown).not.toContain('ins.period')
    expect(m.ins!.grammar).toBeCloseTo(B.grammar.period * (n * 2 >= 4 ? B.grammar.close : 1), 9)
  })
  it('a word weighs its glyphs ×1.5', () => {
    const word = letter(present.id, 0) + letter(present.id, 1) + letter(present.id, 2)
    const a = analyze(withIns(seed(), word), ctxWith(INS()))
    expect(a.ins!.houses.find(h => h.house === present.id)!.s).toBeCloseTo(3 * B.grammar.word, 9)
  })
  it('palindromes count on mirror-symmetric figures', () => {
    expect(a0.symmetry.mirror).toBe(true)
    const a = analyze(withIns(seed(), 'abcba'), ctxWith(INS()))
    expect(a.lines.find(l => l.rule === 'ins.mirror')?.active).toBe(true)
  })
  it('share codes keep the inscription, sanitised', () => {
    const doc: SigilDoc = { ...seed(), ins: { text: 'Lux et Umbra', layout: 'ring', size: 9 } }
    const back = importDesign(exportDesign('t', doc))!
    expect(back.doc.ins).toEqual({ text: 'Lux et Umbra', layout: 'ring', size: 1.4 })
  })
})

describe('R11 inscription · progression', () => {
  it('research grants slots and cap; the game context carries them', async () => {
    const { Game } = await import('../src/core/economy/game')
    const { newState } = await import('../src/core/economy/state')
    const s = newState()
    expect(new Game(s).ctx().ins).toBeUndefined()
    s.research.push('r.ins', 'r.ins2')
    const g = new Game(s)
    const R1 = B.research
    expect(g.ctx().ins?.slots).toBe(R1['r.ins'].slots + R1['r.ins2'].slots)
    expect(g.ctx().ins?.cap).toBeCloseTo(1 + R1['r.ins'].cap + R1['r.ins2'].cap, 9)
  })
})
