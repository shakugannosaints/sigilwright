const host = self as unknown as { onmessage: ((event: MessageEvent) => void) | null; postMessage: (data: unknown) => void }
host.onmessage = async ({ data: { seq, width, height, pixels, bitmap } }) => {
  let canvas: OffscreenCanvas | undefined
  try {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      width * height * 4 > 32 * 1024 * 1024)
      throw new Error('Invalid PNG pixels')
    canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('PNG canvas unavailable')
    if (bitmap instanceof ImageBitmap && bitmap.width === width && bitmap.height === height) ctx.drawImage(bitmap, 0, 0)
    else if (pixels instanceof ArrayBuffer && pixels.byteLength === width * height * 4)
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
    else throw new Error('Invalid PNG source')
    host.postMessage({ seq, blob: await canvas.convertToBlob({ type: 'image/png' }) })
  } catch (error) { host.postMessage({ seq, error: String(error) }) }
  finally { if (bitmap instanceof ImageBitmap) bitmap.close(); if (canvas) canvas.width = canvas.height = 0 }
}
export {}
