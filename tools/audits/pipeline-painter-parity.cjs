async page => {
  const reference = new URL(page.url()).searchParams.get('referenceWorker');
  if (!reference) throw new Error('Set ?referenceWorker=<historical compiled worker URL> on the fixture');
  const baseline = await page.request.get(reference);
  if (!baseline.ok()) throw new Error('Historical worker is unavailable');
  return page.evaluate(source => window.pipelineStress.comparePainter(source), await baseline.text());
}
