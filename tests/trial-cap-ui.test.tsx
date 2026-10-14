import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { game } from '../src/ui/runtime'
import { Trials } from '../src/ui/codex/Codex'
import { TrialBar } from '../src/ui/studio/TrialBar'
import { getLocale, setLocale, t } from '../src/i18n'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state, locale = getLocale()
afterEach(() => { game.state = previous; game.invalidate(); setLocale(locale); vi.restoreAllMocks() })
afterAll(() => vi.unstubAllGlobals())

it.each(['zh-CN', 'en-US'] as const)('marks capped trial rewards in both views in %s', language => {
  setLocale(language); game.state = new Game().state; game.state.ward = 6; game.invalidate()
  const trial = R.trials.must('t.light'), cap = trial.reward.cap ?? 3
  for (const [fraction, capped] of [[0, false], [.5, false], [1, true], [2, true]] as const) {
    game.state.trials[trial.id] = trial.ref * (2 ** ((cap - 1) / trial.reward.coef) - 1) * fraction
    for (const html of [renderToStaticMarkup(<Trials />), renderToStaticMarkup(<TrialBar id={trial.id} />)]) {
      expect(html.includes(t('trial.reward.capped'))).toBe(capped)
    }
  }
})
