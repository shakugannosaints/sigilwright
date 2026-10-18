async page => {
  await page.waitForFunction(() => typeof window.gpuLifecycle === 'function');
  return page.evaluate(() => window.gpuLifecycle());
}
