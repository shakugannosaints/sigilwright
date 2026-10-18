async page => {
  await page.waitForFunction(() => typeof window.gpuCompare === 'function');
  const rows = await page.evaluate(() => window.gpuCompare(true, 'canvas'));
  if (rows.some(row => row.gpuStats.backend !== 'canvas')) throw new Error('Canvas reference was not used');
  return rows;
}
