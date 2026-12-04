/** Quiet two-dimensional ink dust behind the UI. No scene, camera or WebGL runtime. */
export interface Background {
  setIntensity(v: number): void
  setMotion(on: boolean): void
  setStatic(on: boolean): void
  dispose(): void
}

let paintAfter = 0
/** Keep the existing backdrop visible while the editor camera is moving. */
export function deferBackgroundPainting(): void {
  paintAfter = performance.now() + 220
}

export function createBackground(canvas: HTMLCanvasElement): Background | null {
  let context: CanvasRenderingContext2D | null
  try { context = canvas.getContext('2d', { alpha: true }) } catch { return null }
  if (!context) return null
  const ctx = context
  const dpr = Math.min(1, window.devicePixelRatio || 1) * .75
  const palette = ['#e8c47a', '#ede7d8', '#6fe3ff', '#b9a9ee']
  const sprites = palette.map(color => {
    const sprite = document.createElement('canvas'); sprite.width = sprite.height = 24
    const brush = sprite.getContext('2d')
    if (brush) {
      const gradient = brush.createRadialGradient(12, 12, 0, 12, 12, 12)
      gradient.addColorStop(0, color); gradient.addColorStop(.2, color + '88'); gradient.addColorStop(1, color + '00')
      brush.fillStyle = gradient; brush.fillRect(0, 0, 24, 24)
    }
    return sprite
  })
  const dots = Array.from({ length: 520 }, () => {
    const radius = Math.random() < .35 ? .45 + (Math.random() - .5) * .1 : Math.sqrt(Math.random())
    const angle = Math.random() * Math.PI * 2, color = Math.random()
    return { x: Math.cos(angle) * radius * 1.35, y: Math.sin(angle) * radius * .8,
      size: .6 + Math.random() ** 3 * 2.2, phase: Math.random(), color: color < .5 ? 0 : color < .8 ? 1 : color < .92 ? 2 : 3 }
  })
  let width = 1, height = 1, target = .5, alpha = .5, motion = true, still = false, dirty = true
  let mx = 0, my = 0, offsetX = 0, offsetY = 0
  const resize = () => {
    width = Math.max(1, window.innerWidth); height = Math.max(1, window.innerHeight)
    canvas.width = Math.max(1, Math.floor(width * dpr)); canvas.height = Math.max(1, Math.floor(height * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); dirty = true
  }
  const onMove = (e: PointerEvent) => { mx = e.clientX / width - .5; my = e.clientY / height - .5 }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('resize', resize)
  resize()
  let raf = 0, last = 0, time = Math.random() * 100
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    if (now < paintAfter || now - last < 41) return
    const dt = Math.min(.1, (now - last) / 1000); last = now
    if (document.hidden) return
    const delta = target - alpha
    if (still && !dirty && Math.abs(delta) < .004) return
    alpha = Math.abs(delta) < .004 ? target : alpha + delta * (still ? .12 : .05)
    if (!still) {
      if (motion) time += dt
      offsetX += (mx * 12 - offsetX) * .02; offsetY += (my * 9 - offsetY) * .02
    }
    dirty = false
    ctx.clearRect(0, 0, width, height); ctx.globalCompositeOperation = 'lighter'
    const scale = Math.max(width, height) * .65
    for (const dot of dots) {
      const angle = time * .012 * (.4 + dot.phase * .6), c = Math.cos(angle), s = Math.sin(angle)
      const x = width / 2 + (dot.x * c - dot.y * s) * scale + offsetX
      const y = height / 2 + (dot.x * s + dot.y * c) * scale + offsetY
      const size = dot.size * 2
      ctx.globalAlpha = alpha * (.55 + .45 * Math.sin(time * (.6 + dot.phase) + dot.phase * 40))
      ctx.drawImage(sprites[dot.color], x - size / 2, y - size / 2, size, size)
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
  }
  raf = requestAnimationFrame(frame)
  return {
    setIntensity: value => { target = value; dirty = true },
    setMotion: value => { motion = value; dirty = true },
    setStatic: value => { still = value; dirty = true },
    dispose: () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove); window.removeEventListener('resize', resize)
      sprites.forEach(sprite => { sprite.width = sprite.height = 0 })
    },
  }
}
