/** Try an extra column (or phone row) before folding the largest tool groups. */
export function toolbarLayout(groups: { id: string; count: number }[], before: number, after: number, available: number, mobile: boolean) {
  // Button + 2px gap; frame includes padding, borders and both separators.
  const step = mobile ? 46 : 38
  const frame = mobile ? 30 : 32
  const extent = (count: number, lanes: number) => frame
    + (Math.ceil(before / lanes) + Math.ceil(count / lanes) + Math.ceil(after / lanes)) * step
  let count = groups.reduce((n, g) => n + g.count, 0)
  let lanes = extent(count, 1) <= available ? 1 : 2
  const collapsed = new Set<string>()
  for (const g of [...groups].sort((a, b) => b.count - a.count)) {
    if (extent(count, lanes) <= available) break
    if (g.count < 2) continue
    collapsed.add(g.id)
    count -= g.count - 1
  }
  // Fully unlocked tools can need a third phone row after all groups fold.
  while (lanes < 5 && extent(count, lanes) > available) lanes++
  return { lanes, collapsed }
}
