async page => {
  await page.waitForFunction(() => typeof window.gpuBudget === 'function');
  return page.evaluate(() => window.gpuBudget());
}
