async page => {
  const session = await page.context().browser().newBrowserCDPSession();
  try {
    const info = await session.send('SystemInfo.getInfo');
    return { browser: await page.context().browser().version(), viewport: page.viewportSize(),
      devices: info.gpu.devices, renderer: info.gpu.auxAttributes.glRenderer, features: info.gpu.featureStatus };
  } finally { await session.detach(); }
}
