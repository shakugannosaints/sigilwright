/** Recognition identity comes from the slot and awarded stage, never display text. */
export function workRecognitionAudit(run) {
  const counts = Array(7).fill(0)
  const records = (run.events ?? []).filter(e => typeof e.what === 'string' && e.what.startsWith('album ')).flatMap(event => {
    const match = /(?:^|\s)slot=(\d+)(?=\s|$)/.exec(event.what)
    const slot = match ? Number(match[1]) - 1 : -1
    const validSlot = Number.isInteger(slot) && slot >= 0 && slot < counts.length
    const explicit = /(?:^|\s)stage=(\d+)(?=\s|$)/.exec(event.what)
    if (!validSlot) return [{ ...event, slot: null, stage: null }]
    const stage = explicit ? Number(explicit[1]) : counts[slot] + 1
    if (stage < 1 || stage > 3 || stage <= counts[slot]) return [{ ...event, slot, stage: ++counts[slot], duplicate: true }]
    return Array.from({ length: stage - counts[slot] }, () => ({ ...event, slot, stage: ++counts[slot] }))
  })
  const required = Array.from({ length: 7 }, (_, slot) => [1, 2, 3].map(stage => `album.${slot}.${stage}`)).flat()
  const missingRewards = required.filter(key => run.final?.flags?.[key] !== 1)
  const graduatedSlots = [...new Set((run.final?.album ?? [])
    .filter(work => Number.isInteger(work.slot) && work.slot >= 0 && work.slot < 7 && work.stage === 3)
    .map(work => work.slot))].sort((a, b) => a - b)
  const invalidEvents = records.filter((event, i) => event.duplicate || event.slot === null || !Number.isFinite(event.t)
    || i > 0 && event.t < records[i - 1].t)
  return { boundary: 'Three awarded stages per designated slot, checked against actual reward flags and final works. An explicit stage may award several stages in one submission; repeated awards remain invalid.',
    complete: run.freshSave === true && records.length === 21 && counts.every(count => count === 3)
      && !invalidEvents.length && !missingRewards.length && graduatedSlots.length === 7,
    counts, missingRewards, graduatedSlots, invalidEvents, records }
}
