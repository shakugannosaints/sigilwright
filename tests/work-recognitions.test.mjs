import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { graduationHex, graduationSamples } from '../src/content/testing/graduationPresets'
import { albumCommission, enshrine, endingReached, graduationCount } from '../src/content/economy/chapter6'
import { workRecognitionAudit } from '../tools/audits/v3-work-recognitions.mjs'

const completed = () => ({ freshSave: true,
  events: Array.from({ length: 21 }, (_, i) => ({ t: i * 30, what: `album ~同名作品 slot=${Math.floor(i / 3) + 1} P=1000 n=7` })),
  final: { flags: Object.fromEntries(Array.from({ length: 7 }, (_, slot) => [1, 2, 3].map(stage => [`album.${slot}.${stage}`, 1])).flat()),
    album: Array.from({ length: 7 }, (_, slot) => ({ slot, stage: 3 })) },
})
describe('actual work recognition identity', () => {
  it('matches 21 actual Game recognitions with unchanged saved works', () => {
    // Synthetic eligibility fixture only; this is never campaign timing evidence.
    const g = new Game(); g.state.ward = 6
    g.state.research = R.research.all().map(r => r.id)
    for (const r of R.research.all()) if (r.levels) g.state.researchLv[r.id] = r.levels
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.upgrades['u.capacity'] = 40; g.invalidate()
    const child = g.createDesign('reference', graduationHex(4)), events = []
    for (const work of graduationSamples(Number(child.slice(1)))) {
      const did = g.createDesign(work.name, work.doc)
      {
        for (const [cur, cost] of Object.entries(albumCommission(g, work.slot))) g.state.res[cur] = g.state.res[cur].max(cost)
        expect(enshrine(g, did, work.slot)).toBe(true)
        const entry = g.state.album.find(e => e.slot === work.slot)
        events.push({ t: events.length * 30, what: `album ~${entry.name} slot=${work.slot + 1} stage=${entry.stage} P=${entry.P.toFixed(0)} n=7` })
        if (events.length === 3) {
          expect(graduationCount(g.state.album)).toBe(3)
          expect(endingReached(g.state.album)).toBe(false)
          expect(g.state.flags.ending).toBeUndefined()
        }
      }
    }
    expect(g.state.flags.ending).toBe(1)
    expect(graduationCount(g.state.album)).toBe(7)
    expect(endingReached(g.state.album)).toBe(true)
    expect(new Set(events.map(e => e.what)).size).toBe(7)
    expect(workRecognitionAudit({ freshSave: true, events, final: { flags: g.state.flags, album: g.state.album } }).complete).toBe(true)
  }, 30000)
  it('accepts all earned stages when one design keeps its name and quality', () => {
    const run = completed()
    expect(new Set(run.events.map(e => e.what)).size).toBe(7)
    const audit = workRecognitionAudit(run)
    expect(audit.complete).toBe(true)
    expect(audit.records.slice(0, 3).map(e => [e.slot, e.stage])).toEqual([[0, 1], [0, 2], [0, 3]])
    expect(audit.records.map(e => e.what)).toEqual(run.events.map(e => e.what))
  })
  it('rejects missing or duplicate recognitions despite the same total count', () => {
    const missing = completed(); missing.events.pop()
    expect(workRecognitionAudit(missing).complete).toBe(false)
    const duplicate = completed(); duplicate.events[20].what = duplicate.events[0].what
    const audit = workRecognitionAudit(duplicate)
    expect(audit.complete).toBe(false)
    expect(audit.counts).toEqual([4, 3, 3, 3, 3, 3, 2])
    const batch = completed()
    batch.events = Array.from({ length: 7 }, (_, slot) => ({ t: slot, what: `album slot=${slot + 1} stage=3` }))
    expect(workRecognitionAudit(batch).complete).toBe(true)
    batch.events.push({ t: 7, what: 'album slot=1 stage=3' })
    expect(workRecognitionAudit(batch).complete).toBe(false)
  })
  it('requires actual one-time reward flags and seven graduated works', () => {
    const missingReward = completed(); delete missingReward.final.flags['album.4.2']
    expect(workRecognitionAudit(missingReward).missingRewards).toEqual(['album.4.2'])
    expect(workRecognitionAudit(missingReward).complete).toBe(false)
    const missingWork = completed(); missingWork.final.album[6].stage = 2
    expect(workRecognitionAudit(missingWork).complete).toBe(false)
  })
  it('rejects unparseable slots and reversed chronology', () => {
    const unknown = completed(); unknown.events[20].what = 'album ~同名作品 slot=8 P=1000 n=7'
    expect(workRecognitionAudit(unknown).invalidEvents).toHaveLength(1)
    expect(workRecognitionAudit(unknown).complete).toBe(false)
    const reversed = completed(); reversed.events[20].t = 0
    expect(workRecognitionAudit(reversed).complete).toBe(false)
  })
  it('does not treat an inherited album as fresh-save verification', () => {
    const old = completed(); old.freshSave = false
    expect(workRecognitionAudit(old).complete).toBe(false)
  })
})
