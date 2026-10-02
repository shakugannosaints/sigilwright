import * as THREE from 'three'

/**
 * Background layer: a sparse field of drifting "ink dust" behind the UI.
 * Deliberately quiet — low density, low opacity, 24 fps at 0.75× resolution (soft dots upscale
 * invisibly), paused when hidden; a static mode keeps a single still frame.
 */
export interface Background {
  setIntensity(v: number): void
  setMotion(on: boolean): void
  /** Power saving: hold one still frame, re-rendered only when something changes. */
  setStatic(on: boolean): void
  dispose(): void
}

const VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uPixel;
varying vec3 vColor;
varying float vTw;
void main() {
  vec3 p = position;
  float a = uTime * 0.012 * (0.4 + aPhase * 0.6);
  float c = cos(a), s = sin(a);
  p.xy = mat2(c, -s, s, c) * p.xy;
  p.z += sin(uTime * 0.2 + aPhase * 6.283) * 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPixel * (60.0 / -mv.z);
  vColor = aColor;
  vTw = 0.55 + 0.45 * sin(uTime * (0.6 + aPhase) + aPhase * 40.0);
}`

const FRAG = /* glsl */ `
uniform float uAlpha;
varying vec3 vColor;
varying float vTw;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float a = smoothstep(0.5, 0.0, r);
  a *= a;
  gl_FragColor = vec4(vColor, a * uAlpha * vTw);
}`

export function createBackground(canvas: HTMLCanvasElement): Background | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' })
  } catch {
    return null
  }
  // Soft additive dots: rendering below CSS resolution is visually identical and far cheaper.
  const dpr = Math.min(1, window.devicePixelRatio || 1) * 0.75
  renderer.setPixelRatio(dpr)
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
  camera.position.set(0, 0, 60)

  const N = 520
  const pos = new Float32Array(N * 3)
  const size = new Float32Array(N)
  const phase = new Float32Array(N)
  const col = new Float32Array(N * 3)
  const palette = [new THREE.Color('#b9975b'), new THREE.Color('#e9e1ce'), new THREE.Color('#7fb6aa'), new THREE.Color('#b4a8c4')]
  const weights = [0.5, 0.3, 0.12, 0.08]
  for (let i = 0; i < N; i++) {
    // Disc distribution with a soft ring bias.
    const ring = Math.random() < 0.35
    const r = ring ? 26 + (Math.random() - 0.5) * 6 : Math.sqrt(Math.random()) * 58
    const a = Math.random() * Math.PI * 2
    pos[i * 3] = Math.cos(a) * r * 1.35
    pos[i * 3 + 1] = Math.sin(a) * r * 0.8
    pos[i * 3 + 2] = (Math.random() - 0.5) * 30
    size[i] = 0.6 + Math.random() ** 3 * 2.2
    phase[i] = Math.random()
    let pick = Math.random(), k = 0
    while (k < weights.length - 1 && pick > weights[k]) { pick -= weights[k]; k++ }
    const c = palette[k]
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.5 }, uPixel: { value: dpr } },
  })
  const points = new THREE.Points(geo, mat)
  points.rotation.x = -0.35
  scene.add(points)

  let target = 0.5
  let motion = true
  let still = false
  let dirty = 1
  let mx = 0, my = 0
  const onMove = (e: PointerEvent) => { mx = e.clientX / window.innerWidth - 0.5; my = e.clientY / window.innerHeight - 0.5 }
  window.addEventListener('pointermove', onMove, { passive: true })

  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dirty = 1
  }
  resize()
  window.addEventListener('resize', resize)

  let raf = 0
  let last = 0
  let t = Math.random() * 100
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    if (now - last < 41) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (document.hidden || target === 0) return
    const u = mat.uniforms
    if (still) {
      // Settle the view-intensity fade, then stop drawing until the next change.
      const da = target - u.uAlpha.value
      if (!dirty && Math.abs(da) < 0.004) return
      u.uAlpha.value = Math.abs(da) < 0.004 ? target : u.uAlpha.value + da * 0.12
      dirty = 0
    } else {
      if (motion) t += dt
      u.uAlpha.value += (target - u.uAlpha.value) * 0.05
      camera.position.x += (mx * 4 - camera.position.x) * 0.02
      camera.position.y += (-my * 3 - camera.position.y) * 0.02
    }
    u.uTime.value = t
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    setIntensity: v => { target = v; canvas.style.visibility = v > 0 ? 'visible' : 'hidden'; dirty = 1 },
    setMotion: on => { motion = on },
    setStatic: on => { still = on; dirty = 1 },
    dispose: () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('resize', resize)
      geo.dispose(); mat.dispose(); renderer.dispose()
    },
  }
}
