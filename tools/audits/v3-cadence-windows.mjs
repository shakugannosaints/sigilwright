/** Complete sliding windows across chapter boundaries, not just within a chapter. */
export function cadenceWindows(times, seconds, chapters, hours, fromHours = 0) {
  if (!(seconds > 0) || ![seconds, hours, fromHours].every(Number.isFinite) || hours < fromHours)
    throw Error('Invalid cadence observation interval')
  if (times.some(t => !Number.isFinite(t))) throw Error('Invalid cadence event time')
  const start = fromHours * 3600, end = hours * 3600
  const events = [...new Set(times)].filter(t => t >= start && t <= end).sort((a, b) => a - b)
  const rows = chapters.map(c => ({ ward: c.ward, seconds, windows: 0, occupied: 0,
    crossingChapter: 0, coverage: null }))
  let cursor = 0, chapter = 0
  for (let t = start; t + seconds <= end + 1e-9; t += 60) {
    while (chapter + 1 < chapters.length && chapters[chapter + 1].hours * 3600 <= t) chapter++
    while (cursor < events.length && events[cursor] < t) cursor++
    const row = rows[chapter]
    if (!row) continue
    row.windows++
    // Use the same half-open interval as the manual workload report. An event
    // exactly at the right boundary belongs to the following window.
    if (cursor < events.length && events[cursor] < t + seconds) row.occupied++
    if (chapter + 1 < chapters.length && chapters[chapter + 1].hours * 3600 < t + seconds)
      row.crossingChapter++
  }
  for (const row of rows) row.coverage = row.windows ? row.occupied / row.windows : null
  return rows
}
