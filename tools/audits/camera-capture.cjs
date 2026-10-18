async page => {
  const params = new URL(page.url()).searchParams, kind = params.get('case') || 'nested', capture = params.get('capture');
  if (!capture) throw new Error('Provide an absolute temporary capture path');
  await page.goto(page.url());
  await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly && Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'));
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.evaluate(kind => window.pipelineStress.prepare(kind), kind);
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const ready = async () => { await frames(); await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady && document.querySelector('[data-nested-renderer][data-state="ready"]') &&
    !document.querySelector('[data-nested-renderer][data-state="pending"], [data-nested-renderer][data-state="refining"]'), undefined, { timeout: 45000 }); await frames(); };
  await ready();
  const canvas = page.locator('.studio-canvas'), b = await canvas.boundingBox(), x = Math.round(b.x + b.width * .58), y = Math.round(b.y + b.height * .43);
  await page.mouse.move(x, y);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -20);
  // Compare matched poses. The old implementation can start a pan from a
  // stale render if the last wheel state has not committed yet.
  await ready();
  await page.mouse.down({ button: 'middle' }); await page.mouse.move(x + 35, y + 20, { steps: 12 }); await page.mouse.up({ button: 'middle' });
  await ready(); await page.waitForTimeout(300);
  await page.evaluate(() => document.fonts.ready);
  // Explicitly hide notification SVG descendants too, then allow the rendering
  // updates before capture; a hidden parent alone can leave a stale close icon.
  await page.addStyleTag({ content: '.coord-readout, .toasts, .toasts *, .studio-work-status { visibility: hidden !important; }' });
  await frames();
  await canvas.screenshot({ path: capture });
  return page.evaluate(() => { const h = window.pipelineStress; return { view: h.useStudio.getState().planarView,
    matrix: document.querySelector('[data-studio-layer="geometry"] > g').getAttribute('transform'), painting: h.status().painting, errors: h.status().telemetry.errors }; });
}
