import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { createSubarraySample } from '../src/content/economy/subarray-samples'
import { ResearchDetail } from '../src/ui/codex/Codex'
import { game } from '../src/ui/runtime'
import { researchFlagText } from '../src/ui/kit/researchRequirements'
import { curveRequirementText } from '../src/ui/kit/calculations'
import { getLocale, setLocale, t } from '../src/i18n'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state, locale = getLocale()
beforeEach(() => { game.state = new Game().state; game.state.ward = 6; game.invalidate() })
afterEach(() => { game.state = previous; game.invalidate(); setLocale(locale) })
afterAll(() => vi.unstubAllGlobals())
const detail = (id: string) => renderToStaticMarkup(<ResearchDetail id={id} onRule={() => {}} onResearch={() => {}} />)

it.each(['zh-CN', 'en-US'] as const)('confirms Finite Feedback prerequisites and the saved-design proof separately in %s', lang => {
  setLocale(lang)
  game.state.ward = 4
  game.state.life.unities = 1
  // The renderer shares one Game instance, so each fixture needs distinct design IDs.
  game.state.nextId = lang === 'zh-CN' ? 10 : 20
  game.state.research.push('r.ray', 'r.sub', 'r.sub.depth3')
  game.invalidate()
  const rows = () => [...detail('r.sub.cycle').matchAll(/<li data-met="(true|false)">([\s\S]*?)<\/li>/g)]
  const pending = rows()
  expect(pending.map(row => row[1])).toEqual(['true', 'false'])
  expect(pending[0][2]).toContain(t('codex.requirements.met'))
  expect(pending[1][2]).toContain(t('codex.requirements.pending'))
  expect(pending[1][2].replace(/<[^>]+>/g, '')).toContain(t('research.flag.ability.subThree.design'))
  expect(createSubarraySample(game, 'fire', 1)).toHaveLength(4)
  game.checkUnlocks()
  expect(game.researchReady('r.sub.cycle')).toBe(true)
  expect(rows().map(row => row[1])).toEqual(['true', 'true'])
})

it.each(['zh-CN', 'en-US'] as const)('places application and prerequisite research in one prominent group, keeping satisfied requirements in %s', lang => {
  setLocale(lang)
  const html = detail('r.sub.curve')
  const group = html.match(/<section class="cx-requirements"[\s\S]*?<\/section>/)![0]
  expect(group).toContain(`data-research-ref="r.sub.depth2"`)
  expect(group).toContain(`data-research-application="ability.subCurve"`)
  expect(group).toContain(t('codex.requirements.pending'))
  expect(group).toContain('<ul>')
  expect(group).not.toContain('cx-req dim')
  game.state.flags['ability.subCurve'] = 1
  game.invalidate()
  const met = detail('r.sub.curve').match(/<section class="cx-requirements"[\s\S]*?<\/section>/)![0]
  expect(met).toContain(t('codex.requirements.met'))
  expect(met).toContain(`data-research-application="ability.subCurve"`)
})

it.each(['zh-CN', 'en-US'] as const)('resolves every current additional gate into readable translated text in %s', lang => {
  setLocale(lang)
  const flags = [...new Set(R.research.all().filter(r => !r.retired && !r.disabled).flatMap(r => r.requiresFlag ? [r.requiresFlag] : []))]
  for (const flag of flags) {
    const text = researchFlagText(flag, 'scientific')
    expect(text, flag).not.toMatch(/\{\w+\}|research\.flag\./)
    expect(text.length).toBeGreaterThan(6)
  }
})

it('uses the actual certificate benchmark and the registered prerequisite names', () => {
  expect(researchFlagText('ability.subCurve', 'scientific')).toContain(curveRequirementText(BAL.ch4.unity.designP, 'scientific'))
  expect(researchFlagText('ability.subThree', 'scientific')).toContain(t(R.research.must('r.sub.depth3').nameKey))
  expect(researchFlagText('ability.subLens', 'scientific')).toContain(t(R.research.must('r.ley2').nameKey))
  expect(researchFlagText('ability.subLens', 'scientific')).toContain(t(R.upgrades.must('rw.lens').nameKey))
})
