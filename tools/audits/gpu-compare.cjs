async page => {
  await page.waitForFunction(() => typeof window.gpuCompare === 'function');
  const rows = await page.evaluate(() => window.gpuCompare(true));
  const capture = new URL(page.url()).searchParams.get('capture');
  if (capture) await page.screenshot({ path: capture, fullPage: true });
  if (rows.some(r => r.gpuStats.backend !== (r.name === 'degenerate-fallback' ? 'canvas' : 'webgl2') || !r.inkB)) throw new Error('GPU comparison did not render');
  for (const row of rows) {
    const deep = row.name === 'deep';
    if (row.name === 'degenerate-fallback' && (row.mae || row.rms)) throw new Error('Degenerate path fallback changed pixels');
    if (row.rms > (deep ? 2 : .5) || row.mae > .6 || row.max > (deep ? 64 : 20) || row.changedPixels / row.pixels > .02 || Math.abs(row.inkA - row.inkB) / row.inkA > .01)
      throw new Error(`GPU visual difference exceeds the recorded acceptance envelope: ${JSON.stringify(row)}`);
  }
  return rows;
}
