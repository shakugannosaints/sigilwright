async page => {
  // Diagnostic only: install before the ordinary stress/repaint audit. A fresh
  // browser context removes the override. Production has no query-based flags.
  const params = new URL(page.url()).searchParams, url = params.get('rasterWorker');
  if (!url) throw new Error('Set rasterWorker to the current nested.worker URL');
  const response = await page.request.get(url);
  if (!response.ok()) throw new Error('Raster Worker is unavailable');
  await page.addInitScript(({ source, firstOnly }) => {
    const NativeWorker = window.Worker;
    const prefix = ';(()=>{const read=OffscreenCanvas.prototype.getContext;OffscreenCanvas.prototype.getContext=function(type,options){return read.call(this,type,type==="2d"?{...options,willReadFrequently:true}:options)}})();\n';
    const workerURL = URL.createObjectURL(new Blob([prefix, source], { type: 'text/javascript' }));
    let nested = 0;
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        const override = String(url).includes('/nested.worker-') && (!firstOnly || nested++ === 0);
        super(override ? workerURL : url, options);
      }
    };
  }, { source: await response.text(), firstOnly: params.get('firstOnly') === 'true' });
  await page.goto(page.url());
  return { installed: true, firstOnly: params.get('firstOnly') === 'true' };
}
