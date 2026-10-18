async page => {
  await page.goto(new URL('/tests/fixtures/pipeline-stress.html', page.url()).href);
  await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
  const rows = [], check = (name, pass, detail) => { rows.push({ name, pass, detail }); if (!pass) throw new Error(JSON.stringify(rows.at(-1))); };
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const reset = async () => { await page.evaluate(() => { const h = window.pipelineStress; h.useStudio.getState().load(); h.useStudio.getState().set({ tool: 'circle', snap: false }) }); await frames(); };
  await page.evaluate(() => {
    const read = () => {
      const svg = document.querySelector('[data-studio-layer="geometry"]'), r = svg.getBoundingClientRect();
      const [ox, oy, base] = svg.firstElementChild.getAttribute('transform').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi).map(Number);
      return { ox, oy, base, unit: Math.min(r.width, r.height) * .42, left: r.left, top: r.top, width: r.width, height: r.height };
    };
    const wheel = (v, delta, x, y) => { const zoom = Math.min(12, Math.max(.35, v.base / v.unit * Math.exp(-delta * .0015))), k = zoom * v.unit / v.base;
      return { ...v, base: zoom * v.unit, ox: v.ox + (x - v.ox) * (1 - k), oy: v.oy + (y - v.oy) * (1 - k) }; };
    const fire = (v, delta, x, y) => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: v.left + x, clientY: v.top + y, deltaY: delta });
      document.querySelector('.studio-canvas').dispatchEvent(event);
      // WheelEvent uses integer client coordinates; PointerEvent retains fractions.
      return wheel(v, delta, event.clientX - v.left, event.clientY - v.top);
    };
    const pointer = (type, v, x, y) => document.querySelector('[data-studio-layer="geometry"]').dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 61, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: v.left + x, clientY: v.top + y }));
    window.cameraProbe = { read, wheel, fire, pointer };
  });
  await reset();
  const click = await page.evaluate(() => {
    const p = window.cameraProbe; let v = p.read(); const x = v.width * .58, y = v.height * .43;
    for (let i = 0; i < 40; i++) v = p.fire(v, i < 24 ? -20 : 20, x + i % 3, y - i % 2);
    p.pointer('pointerdown', v, x, y); p.pointer('pointerup', v, x, y);
    const shape = window.pipelineStress.useStudio.getState().doc.shapes[0];
    return { expected: { x: (x - v.ox) / v.base, y: -(y - v.oy) / v.base }, actual: shape?.p, count: window.pipelineStress.useStudio.getState().doc.shapes.length };
  });
  check('same-task wheel burst followed by drawing uses the latest camera', click.count === 1 && Math.abs(click.actual.cx - click.expected.x) < 1e-9 && Math.abs(click.actual.cy - click.expected.y) < 1e-9, click);
  await frames();
  const drag = await page.evaluate(() => {
    const h = window.pipelineStress, p = window.cameraProbe, shape = h.useStudio.getState().doc.shapes[0], before = { ...shape.p };
    h.useStudio.getState().set({ tool: 'select', selection: [shape.id], snap: false });
    let v = p.read(); const x = v.ox + before.cx * v.base, y = v.oy - before.cy * v.base;
    v = p.fire(v, -90, x, y);
    p.pointer('pointerdown', v, x, y); p.pointer('pointermove', v, x + 30, y - 15); p.pointer('pointerup', v, x + 30, y - 15);
    // A center handle follows the final pointer world position (its original
    // drag contract), including WheelEvent's integer anchor coordinates.
    return { expected: { x: (x + 30 - v.ox) / v.base, y: -(y - 15 - v.oy) / v.base }, actual: h.useStudio.getState().doc.shapes[0].p };
  });
  check('immediate post-wheel handle drag keeps screen/world coordinates aligned', Math.abs(drag.actual.cx - drag.expected.x) < 1e-9 && Math.abs(drag.actual.cy - drag.expected.y) < 1e-9, drag);
  await reset();
  const before = await page.evaluate(() => window.cameraProbe.read()), x = Math.round(before.left + before.width * .58), y = Math.round(before.top + before.height * .43);
  await page.mouse.move(x, y); await page.mouse.wheel(0, -120); await frames();
  const zoomed = await page.evaluate(() => window.cameraProbe.read());
  check('native wheel preserves the world point under the cursor', Math.abs((x - before.left - before.ox) / before.base - (x - zoomed.left - zoomed.ox) / zoomed.base) < 1e-9 &&
    Math.abs((y - before.top - before.oy) / before.base - (y - zoomed.top - zoomed.oy) / zoomed.base) < 1e-9, { before, zoomed });
  await page.mouse.down({ button: 'middle' }); await page.mouse.move(x + 30, y + 20, { steps: 8 }); await page.mouse.up({ button: 'middle' }); await frames();
  const panned = await page.evaluate(() => window.cameraProbe.read());
  check('native pan retains every pixel of displacement', Math.abs(panned.ox - zoomed.ox - 30) < 1e-8 && Math.abs(panned.oy - zoomed.oy - 20) < 1e-8, panned);
  await reset();
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  const touchBefore = await page.evaluate(() => window.cameraProbe.read()), mx = touchBefore.left + touchBefore.width * .55, my = touchBefore.top + touchBefore.height * .46;
  const touch = (type, radius, dx = 0, dy = 0) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [
    { id: 1, x: mx + dx - radius, y: my + dy, radiusX: 1, radiusY: 1, force: 1 }, { id: 2, x: mx + dx + radius, y: my + dy, radiusX: 1, radiusY: 1, force: 1 }] });
  await touch('touchStart', 40);
  for (let i = 1; i <= 10; i++) await touch('touchMove', 40 + 2 * i, i, .5 * i);
  await touch('touchEnd', 0); await frames();
  const touchAfter = await page.evaluate(() => window.cameraProbe.read());
  check('native two-finger zoom/pan preserves its moving midpoint anchor', Math.abs(touchAfter.base / touchBefore.base - 1.5) < 1e-4 &&
    Math.abs((mx - touchBefore.left - touchBefore.ox) / touchBefore.base - (mx + 10 - touchAfter.left - touchAfter.ox) / touchAfter.base) * touchAfter.base < 1 &&
    Math.abs((my - touchBefore.top - touchBefore.oy) / touchBefore.base - (my + 5 - touchAfter.top - touchAfter.oy) / touchAfter.base) * touchAfter.base < 1, { touchBefore, touchAfter });
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await client.detach();
  await reset();
  const exit = await page.evaluate(() => {
    const h = window.pipelineStress, p = window.cameraProbe; let v = p.read();
    v = p.fire(v, -65, v.width * .6, v.height * .4); window.dispatchEvent(new Event('beforeunload'));
    return { expected: v.base / v.unit, stored: h.useStudio.getState().planarView, draft: h.game.state.studioDraft?.editor?.planarView };
  });
  check('exit flush persists a pending frame before the ordinary save handlers', Math.abs(exit.stored?.zoom - exit.expected) < 1e-9 && exit.stored.zoom === exit.draft?.zoom, exit);
  const newId = await page.evaluate(() => {
    const h = window.pipelineStress, p = window.cameraProbe, v = p.read(); p.fire(v, -100, v.width * .6, v.height * .4);
    const id = h.game.createDesign('相机切换保护', { ...h.useStudio.getState().doc, shapes: [] }); h.useStudio.getState().load(id); return id;
  });
  await page.waitForTimeout(500);
  const switched = await page.evaluate(() => ({ id: window.pipelineStress.useStudio.getState().designId, view: window.pipelineStress.useStudio.getState().planarView, matrix: window.cameraProbe.read() }));
  check('late camera cleanup cannot overwrite the newly opened design', switched.id === newId && (!switched.view || switched.view.zoom === 1 && switched.view.px === 0 && switched.view.py === 0) && Math.abs(switched.matrix.base / switched.matrix.unit - 1) < 1e-9, switched);
  const errors = await page.evaluate(() => window.pipelineStress.status().telemetry.errors);
  check('interaction checks raised no application errors', errors.length === 0, errors);
  return rows;
}
