async page => {
  const url = new URL(page.url()), capture = url.searchParams.get('capture');
  url.searchParams.delete('trace'); url.searchParams.delete('isolate');
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(url.href);
  await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly &&
    Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'));
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  // A small drawing exercises the same top-bar layout without a deep repaint
  // masking a layout regression. The pressure audit covers both large designs.
  await page.evaluate(() => window.pipelineStress.prepare('ordinary'));
  await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady);
  await page.addStyleTag({ content: '.toasts,.studio-work-status {visibility:hidden!important}' });
  const rows = [];
  for (const viewport of [{ width: 1600, height: 1000 }, { width: 1000, height: 800 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport); await page.waitForTimeout(200);
    for (const collapsed of [false, true]) {
      await page.evaluate(collapsed => { const ui = window.pipelineStress.useUI.getState();
        ui.setSettings({ panels: { ...ui.settings.panels, 'studio.left': { width: 120, collapsed } } }); }, collapsed);
      for (const tool of ['select', 'paint', 'select']) {
        await page.evaluate(tool => window.pipelineStress.useStudio.getState().setTool(tool), tool);
        await page.waitForFunction(tool => window.pipelineStress.useStudio.getState().tool === tool && !!document.querySelector('[data-paint-toolbar]') === (tool === 'paint'), tool);
        await page.waitForTimeout(150);
        const row = await page.evaluate(() => {
          const studio = document.querySelector('.view.studio'), h = window.pipelineStress;
          const measure = el => { const r = el.getBoundingClientRect(), css = getComputedStyle(el); return {
            tag: el.tagName, class: el.getAttribute('class'), display: css.display, fontSize: css.fontSize,
            rect: [r.x, r.y, r.width, r.height] }; };
          return { tool: h.useStudio.getState().tool, mobile: document.documentElement.classList.contains('is-mobile'),
            mode: studio.getAttribute('data-paint-mode'), toolbar: !!studio.querySelector('[data-paint-toolbar]'),
            header: measure(studio.querySelector('.studio-top')),
            children: [...studio.querySelector('.studio-top').children].map(measure) };
        });
        if (row.mode !== null && (row.mode === 'true') !== row.toolbar) throw new Error('Paint layout marker out of sync');
        rows.push({ viewport, collapsed, ...row });
      }
    }
  }
  // Actual buttons must switch the same marker as restored/programmatic tool state.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.evaluate(() => { const h = window.pipelineStress; h.useUI.getState().setSettings({ panels: {} }); h.useStudio.getState().setTool('select'); });
  await page.locator('[data-tool="paint"]').click();
  await page.waitForSelector('[data-paint-toolbar]');
  await page.locator('[data-paint-draw]').click();
  await page.waitForFunction(() => window.pipelineStress.useStudio.getState().tool === 'select' && !document.querySelector('[data-paint-toolbar]'));
  const errors = await page.evaluate(() => window.pipelineStress.status().telemetry.errors);
  if (errors.length) throw new Error(errors.join('\n'));
  if (capture) await page.locator('.view.studio').screenshot({ path: capture, animations: 'disabled' });
  return { rows, nativeButtons: true, errors };
}
