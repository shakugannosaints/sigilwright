import { setupLeyReview } from './ley-ui-review'
import { R } from '../../src/core/registry'
import { game } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useUI } from '../../src/ui/store'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { graduationHex } from '../../src/content/testing/graduationPresets'
import { albumCheck } from '../../src/content/economy/chapter6'

/** Synthetic late-game UI coverage on an isolated browser origin. */
export function seedMobileExperience() {
  setupLeyReview(true)
  game.state.ward = 6
  game.state.research = R.research.all().map(r => r.id)
  for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
  for (const resource of R.resources.all()) game.state.res[resource.id] = game.state.res.mana.add(1e15)
  game.invalidate()
  let doc = addShape(emptyDoc(), 'tri', { cx: -.25, cy: 0, R: .35, rot: 0 }).doc
  doc = addShape(doc, 'circle', { cx: .25, cy: 0, r: .35 }).doc
  const id = game.createDesign('移动端创作验证', doc)
  game.state.album = [{ id: 'mobile-a1', did: id, name: '移动端作品预览', doc, P: 123456, at: 12000, sig: [], named: [], slot: 0, stage: 3 }]
  useUI.getState().openStudio(id)
  useStudio.getState().load(id)
  return id
}

export function seedAlbumSubmission() {
  game.state.album = []
  game.state.res.insight = game.state.res.insight.add('1e1000000')
  game.state.res.aether = game.state.res.aether.add('1e1000000')
  const id = game.createDesign('图录收录验证', graduationHex())
  const check = albumCheck(game, id, 0)
  if (!check?.ok || check.stage !== 3 || !check.cost.insight) throw new Error('Album test design must qualify for the first graduation with an insight cost')
  useUI.getState().setSettings({ sigilPreviews: false, fontScale: 1.5 })
  useUI.getState().setView('album')
  return id
}

export { game, useStudio, useUI }
