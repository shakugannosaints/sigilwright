async page => {
  const params = new URL(page.url()).searchParams, sourceURL = params.get('worker'), mode = params.get('mode') || 'unavailable';
  if (!sourceURL) throw new Error('Set worker to the compiled nested.worker URL');
  const response = await page.request.get(sourceURL);
  if (!response.ok()) throw new Error('Worker source unavailable');
  await page.addInitScript(({ source, mode }) => {
    const prefix = `const originalContext=OffscreenCanvas.prototype.getContext;OffscreenCanvas.prototype.getContext=function(type,options){if(type==='webgl2'){if(${JSON.stringify(mode)}==='unavailable')return null;const gl=originalContext.call(this,type,options);if(gl)setTimeout(()=>gl.getExtension('WEBGL_lose_context')?.loseContext(),50);return gl}return originalContext.call(this,type,options)};\n`;
    const workerURL = URL.createObjectURL(new Blob([prefix, source], { type: 'text/javascript' })), NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker { constructor(url, options) { super(String(url).includes('nested.worker-') ? workerURL : url, options) } };
  }, { source: await response.text(), mode });
  await page.goto(page.url());
  const rows = await page.evaluate(mode => window.gpuCompare(mode === 'lost'), mode);
  const selected = mode === 'lost' ? rows.filter(row => row.name === 'deep') : rows;
  // Native Canvas-to-surface and Canvas-to-bitmap differ very slightly on this
  // multi-million-path scene even without GPU strokes; gpu-canvas-repeat.cjs
  // records that control. Keep a much tighter envelope than GPU antialiasing.
  if (selected.some(row => row.gpuStats.backend !== 'canvas' || row.mae > .001 || row.rms > .05 || row.max > 8 || row.changedPixels))
    throw new Error(`GPU failure did not fall back within the Canvas repeatability envelope: ${JSON.stringify(rows)}`);
  return { mode, rows };
}
