/** Try an extra column (or phone row) before folding the largest tool groups. */
export function toolbarLayout(groups: { id: string; count: number }[], after: number, available: number, mobile: boolean) {
  const step = mobile ? 44 : 38
  const padding = mobile ? 10 : 14
  const extent = (count: number, lanes: number) => padding + 18
    + (Math.ceil(2 / lanes) + Math.ceil(count / lanes) + Math.ceil(after / lanes)) * step
  let count = groups.reduce((n, g) => n + g.count, 0)
  let lanes = extent(count, 1) <= available ? 1 : 2
  const collapsed = new Set<string>()
  for (const g of [...groups].sort((a, b) => b.count - a.count)) {
    if (extent(count, lanes) <= available) break
    if (g.count < 2) continue
    collapsed.add(g.id)
    count -= g.count - 1
  }
  // Very short desktop canvases need more columns even after every group folds.
  // Keep every control reachable; phone rails retain their existing two-row layout.
  while (!mobile && lanes < 5 && extent(count, lanes) > available) lanes++
  return { lanes, collapsed }
}
