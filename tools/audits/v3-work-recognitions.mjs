/** Recognition identity comes from the slot and awarded stage, never display text. */
export function workRecognitionAudit(run) {
  const counts = Array(7).fill(0)
  const records = (run.events ?? []).filter(e => typeof e.what === 'string' && e.what.startsWith('album ')).map(event => {
    const match = /(?:^|\s)slot=(\d+)(?=\s|$)/.exec(event.what)
    const slot = match ? Number(match[1]) - 1 : -1
    const validSlot = Number.isInteger(slot) && slot >= 0 && slot < counts.length
    return { ...event, slot: validSlot ? slot : null, stage: validSlot ? ++counts[slot] : null }
  })
  const required = Array.from({ length: 7 }, (_, slot) => [1, 2, 3].map(stage => `album.${slot}.${stage}`)).flat()
  const missingRewards = required.filter(key => run.final?.flags?.[key] !== 1)
  const graduatedSlots = [...new Set((run.final?.album ?? [])
    .filter(work => Number.isInteger(work.slot) && work.slot >= 0 && work.slot < 7 && work.stage === 3)
    .map(work => work.slot))].sort((a, b) => a - b)
  const invalidEvents = records.filter((event, i) => event.slot === null || !Number.isFinite(event.t)
    || i > 0 && event.t < records[i - 1].t)
  return { boundary: 'Three chronological recognitions per designated slot, checked against actual awarded flags and final works. Reused names or identical displayed quality remain valid.',
    complete: run.freshSave === true && records.length === 21 && counts.every(count => count === 3)
      && !invalidEvents.length && !missingRewards.length && graduatedSlots.length === 7,
    counts, missingRewards, graduatedSlots, invalidEvents, records }
}
