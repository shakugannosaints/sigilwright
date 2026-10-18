async page => {
  const reference = new URL(page.url()).searchParams.get('referenceAnalysis');
  if (!reference) throw new Error('Set referenceAnalysis to the historical compute.worker URL');
  const referenceResponse = await page.request.get(reference);
  if (!referenceResponse.ok()) throw new Error('Historical analysis Worker is unavailable');
  const referenceSource = await referenceResponse.text();
  const target = new URL('/tests/fixtures/pipeline-stress.html', page.url()).href;
  await page.goto(target);
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => window.pipelineStress.useUI.getState().settings.sigilPreviews === false);
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.evaluate(() => {
    const NativeWorker = window.Worker;
    window.sliceAudit = { requests: [], progress: [], cancels: [], cancelled: [], results: [], snapshots: new Map(), NativeWorker };
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options); this.role = options?.name;
        if (this.role === 'analysis') this.addEventListener('message', ({ data }) => {
          const a = window.sliceAudit, at = performance.now();
          if (data.type === 'progress') a.progress.push({ id: data.id, at });
          if (data.type === 'cancelled') a.cancelled.push({ id: data.id, at });
          if (data.type === 'analysis') {
            a.results.push({ id: data.id, at });
            a.lastResult = structuredClone(data); a.lastRequest = a.snapshots.get(data.id);
          }
        });
      }
      postMessage(message, options) {
        if (this.role === 'analysis') {
          const a = window.sliceAudit, at = performance.now();
          if (message.type === 'cancel') a.cancels.push({ id: message.id, at });
          else {
            if (message.snapshot !== undefined) this.snapshot = message.snapshot;
            a.requests.push({ id: message.id, at });
            a.snapshots.set(message.id, structuredClone({ ...message, snapshot: this.snapshot, base: undefined }));
          }
        }
        super.postMessage(message, options);
      }
    };
  });
  await page.evaluate(() => window.pipelineStress.prepare('segments', 900));
  await page.waitForFunction(() => window.sliceAudit.progress.length > 0, undefined, { timeout: 30000 });
  let lastEditAt = 0;
  for (let i = 1; i <= 8; i++) { lastEditAt = await page.evaluate(i => { window.pipelineStress.edit(i); return performance.now(); }, i); await page.waitForTimeout(100); }
  await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady, undefined, { timeout: 90000 });
  const result = await page.evaluate(async ({ referenceSource, lastEditAt }) => {
    const a = window.sliceAudit, readyAt = performance.now(), actual = structuredClone(a.lastResult), request = structuredClone(a.lastRequest);
    const oracleURL = URL.createObjectURL(new Blob([referenceSource], { type: 'text/javascript' }));
    const oracle = new a.NativeWorker(oracleURL, { type: 'module', name: 'analysis' });
    const expected = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Cold oracle timed out')), 90000);
      oracle.onmessage = ({ data }) => { if (data.type === 'analysis') { clearTimeout(timer); resolve(data) } else if (data.type === 'error') { clearTimeout(timer); reject(new Error(data.message)) } };
      oracle.onerror = error => { clearTimeout(timer); reject(new Error(error.message)) };
      oracle.postMessage({ ...request, id: 999999 });
    }).finally(() => { oracle.terminate(); URL.revokeObjectURL(oracleURL) });
    const digest = async data => {
      const normalized = JSON.stringify({ analysis: data.analysis, points: data.points }, (_, value) =>
        value instanceof Map ? [...value] : value instanceof Set ? [...value] : ArrayBuffer.isView(value) ? [...value] : value);
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized)))].map(x => x.toString(16).padStart(2, '0')).join('');
    };
    const actualHash = await digest(actual), expectedHash = await digest(expected);
    return { requests: a.requests, cancels: a.cancels, cancelled: a.cancelled, results: a.results,
      cancelLatencyMs: a.cancels.map(c => ({ id: c.id, ms: a.cancelled.find(r => r.id === c.id)?.at - c.at })),
      lastEditToReadyMs: readyAt - lastEditAt, numericSHA256: actualHash, oracleSHA256: expectedHash,
      equal: actualHash === expectedHash, ready: true, errors: window.pipelineStress.status().telemetry.errors };
  }, { referenceSource, lastEditAt });
  if (!result.equal || !result.cancelled.length || result.errors.length) throw new Error(JSON.stringify(result));
  return result;
}
