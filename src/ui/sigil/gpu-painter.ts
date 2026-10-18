import { SIGIL_APPEARANCE as A } from './appearance'
import { gpuColor, MAX_GPU_PIECES, prepareGpuGeometry, type GpuGeometry } from './gpu-path'
import { GpuFrameSchedule } from './gpu-schedule'
import { compose, IDENTITY, intersectsTile, tileLayout, type PaintPlan, type PaintRequest, type PaintStats, type Transform } from './tile-plan'

const STRIDE = 14, MAX_BATCH = 65536, MAX_GPU_PIXELS = 8 * 1024 * 1024
export class GpuFrameUnsupported extends Error {}
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 placement;
layout(location=1) in vec4 style;
layout(location=2) in vec4 color;
layout(location=3) in vec2 fade;
uniform sampler2D geometry;
uniform vec4 camera;
uniform vec2 size;
out vec2 local;
flat out ivec2 range;
flat out vec4 pigment;
flat out vec4 brush;
vec4 read(int i) { return texelFetch(geometry,ivec2(i%256,i/256),0); }
void main() {
  vec4 bounds=read(int(style.x)*2), info=read(int(style.x)*2+1);
  float scale=length(placement.xy)*camera.z;
  float pad=(style.w*.5+1.0/camera.w)/scale;
  vec2 corners[6]=vec2[6](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
  local=mix(bounds.xy-vec2(pad),bounds.zw+vec2(pad),corners[gl_VertexID]);
  vec2 world=placement.zw+vec2(placement.x*local.x-style.y*placement.y*local.y,placement.y*local.x+style.y*placement.x*local.y);
  vec2 screen=vec2(camera.x+camera.z*world.x,camera.y-camera.z*world.y);
  gl_Position=vec4(2.0*screen.x/size.x-1.0,1.0-2.0*screen.y/size.y,0,1);
  range=ivec2(info.xy); pigment=vec4(color.rgb,color.a*style.z);
  brush=vec4(scale*camera.w,style.w*camera.w,fade);
}`
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D geometry;
in vec2 local;
flat in ivec2 range;
flat in vec4 pigment;
flat in vec4 brush;
out vec4 outputColor;
vec4 read(int i) { return texelFetch(geometry,ivec2(i%256,i/256),0); }
void main() {
  float distance=1e30;
  for(int i=0;i<${MAX_GPU_PIECES};i++) {
    if(i>=range.y) break;
    vec4 p=read(range.x+i*2), type=read(range.x+i*2+1);
    if(type.x>0.5) distance=min(distance,abs(length(local-p.xy)-p.z));
    else { vec2 edge=p.zw-p.xy; float h=clamp(dot(local-p.xy,edge)/max(dot(edge,edge),1e-30),0.0,1.0); distance=min(distance,length(local-p.xy-edge*h)); }
  }
  float alpha=clamp(.5+brush.y*.5-distance*brush.x,0.0,1.0);
  if(brush.w>brush.z) {
    float t=clamp((length(local)-brush.z)/(brush.w-brush.z),0.0,1.0)*4.0;
    float stops[5]=float[5](1.0,.8,.45,.15,0.0);
    int i=min(3,int(t)); alpha*=mix(stops[i],stops[i+1],t-float(i));
  }
  alpha*=pigment.a;
  outputColor=vec4(pigment.rgb*alpha,alpha);
}`

interface TimerExtension { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

/** An optional stroke-only backend. All instance order and depth opacity are
 * retained; unsupported paint semantics are admitted by the Canvas renderer. */
export class GpuPainter {
  private canvas = new OffscreenCanvas(1, 1)
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private texture: WebGLTexture
  private buffer: WebGLBuffer
  private vao: WebGLVertexArrayObject
  private timer: TimerExtension | null
  private data = new Float32Array(MAX_BATCH * STRIDE)
  private prepared?: { plan: PaintPlan; geometry: GpuGeometry }
  private batch = 32768
  private pixelBudget = 4 * 1024 * 1024
  private schedule: GpuFrameSchedule
  private inFlight?: { sync: WebGLSync; query: WebGLQuery | null; stats: PaintStats }

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL2 unavailable')
    this.gl = gl
    const shaders: WebGLShader[] = []
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(type)!
        shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader)
      }
      const program = gl.createProgram()!
      shaders.forEach(shader => gl.attachShader(program, shader)); gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { const message = gl.getProgramInfoLog(program); gl.deleteProgram(program); throw new Error(`GPU stroke program: ${message}`) }
      this.program = program
    } catch (error) { gl.getExtension('WEBGL_lose_context')?.loseContext(); throw error }
    finally { shaders.forEach(shader => gl.deleteShader(shader)) }
    this.texture = gl.createTexture()!; this.buffer = gl.createBuffer()!; this.vao = gl.createVertexArray()!
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.STREAM_DRAW)
    for (const [i, size, offset] of [[0, 4, 0], [1, 4, 4], [2, 4, 8], [3, 2, 12]]) {
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4); gl.vertexAttribDivisor(i, 1)
    }
    this.schedule = new GpuFrameSchedule()
  }

  static geometry(plan: PaintPlan, ink?: string) {
    const color = ink ? gpuColor(ink) : undefined
    if (ink && !color) return
    // Canvas's radial brush takes its alpha from the fade stops, not ink alpha.
    if (color && color[3] !== 1 && plan.definitions.some(d => d.paths.some(p => p.fade))) return
    return prepareGpuGeometry(plan)
  }
  forgetScene() { this.prepared = undefined }
  private fenceDone(sync: WebGLSync) {
    if (this.gl.isContextLost()) throw new Error('GPU context lost')
    const status = this.gl.clientWaitSync(sync, 0, 0)
    if (status === this.gl.WAIT_FAILED) throw new Error('GPU fence failed')
    return status !== this.gl.TIMEOUT_EXPIRED
  }
  private async finishBatch(current: () => boolean): Promise<boolean> {
    const batch = this.inFlight
    if (!batch) return current()
    const { gl } = this, at = performance.now()
    let done = false
    try {
      if (!await this.schedule.wait(() => this.fenceDone(batch.sync), current)) return false
      done = true
      let gpuMs: number | undefined
      if (batch.query && gl.getQueryParameter(batch.query, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(this.timer!.GPU_DISJOINT_EXT)) {
        gpuMs = Number(gl.getQueryParameter(batch.query, gl.QUERY_RESULT)) / 1e6
        batch.stats.gpuMs = (batch.stats.gpuMs ?? 0) + gpuMs
        if (gpuMs > 4) { this.batch = Math.max(4096, Math.floor(this.batch * .6)); this.pixelBudget = Math.max(262144, this.pixelBudget * .6) }
        else if (gpuMs < 1.5) { this.batch = Math.min(MAX_BATCH, Math.floor(this.batch * 1.25)); this.pixelBudget = Math.min(8 * 1024 * 1024, this.pixelBudget * 1.25) }
      }
      this.schedule.record(gpuMs)
      return true
    } finally {
      batch.stats.batchWaitMs! += performance.now() - at
      if (done) { gl.deleteSync(batch.sync); if (batch.query) gl.deleteQuery(batch.query); this.inFlight = undefined }
    }
  }

  async paint(request: PaintRequest, geometry: GpuGeometry, current: () => boolean,
    present: (canvas: OffscreenCanvas, overview: boolean) => void, overview = true): Promise<PaintStats | undefined> {
    const { gl } = this, began = performance.now(), { view } = request, layout = tileLayout(view), ss = 2, ratio = layout.ratio * ss
    if (![view.ox, view.oy, view.ppu, request.opacity, request.stroke].every(Number.isFinite) || request.opacity < 0 || request.opacity > 1 || !(request.stroke > 0) || request.stroke > 10000 || !(view.ppu > 0) || view.ppu > 1e6 || Math.max(Math.abs(view.ox), Math.abs(view.oy)) > 2 ** 20)
      throw new GpuFrameUnsupported('GPU camera exceeds precision envelope')
    const width = Math.ceil(Math.max(1, view.width) * layout.ratio) * ss, height = Math.ceil(Math.max(1, view.height) * layout.ratio) * ss
    if (width * height > MAX_GPU_PIXELS || Math.max(width, height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new GpuFrameUnsupported('GPU frame exceeds memory budget')
    const fallback = gpuColor(request.ink)
    if (!fallback) throw new Error('Unsupported GPU ink')
    this.schedule.begin()
    // A cancelled job can leave its one submitted batch on the device. Retire
    // it before any replacement uploads/resizes; rapid edits cannot grow a queue.
    if (!await this.finishBatch(current)) return
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height }
    gl.viewport(0, 0, width, height); gl.useProgram(this.program); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texture)
    if (this.prepared?.plan !== request.plan) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, geometry.width, geometry.height, 0, gl.RGBA, gl.FLOAT, geometry.texture)
      this.prepared = { plan: request.plan, geometry }
    }
    gl.uniform1i(gl.getUniformLocation(this.program, 'geometry'), 0)
    gl.uniform4f(gl.getUniformLocation(this.program, 'camera'), view.ox, view.oy, view.ppu, ratio)
    gl.uniform2f(gl.getUniformLocation(this.program, 'size'), width / ratio, height / ratio)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0)
    // Resolve static style, texture lookup and bounds once per definition,
    // instead of repeating them for millions of placed paths.
    const defs = new Map(request.plan.definitions.map(d => {
      const opacity = request.opacity * A.nestedDepthOpacity ** d.depth
      return [d.key, { ...d, paths: d.paths.map(path => {
        const index = geometry.indices.get(path.d)!, offset = index * 8
        const ink = path.ink === A.brass || !path.ink ? fallback : gpuColor(path.ink)
        if (!ink) throw new Error('Unsupported GPU pigment')
        const stroke = path.relativeStyle ? (path.width ?? 1) * request.stroke * A.nestedStroke : path.width ?? request.stroke * A.nestedStroke
        return { index, ink, stroke, alpha: path.relativeStyle ? (path.opacity ?? 1) * opacity : path.opacity ?? opacity,
          pieces: geometry.texture[offset + 5], bw: geometry.texture[offset + 2] - geometry.texture[offset], bh: geometry.texture[offset + 3] - geometry.texture[offset + 1],
          pad: stroke * .5 + 1 / ratio, from: path.fade?.from ?? -1, to: path.fade?.to ?? -1 }
      }) }]
    }))
    let padding = Math.max(3, request.stroke * A.nestedStroke / 2 + 1)
    for (const d of request.plan.definitions) for (const p of d.paths) {
      const stroke = p.relativeStyle ? (p.width ?? 1) * request.stroke * A.nestedStroke : p.width ?? request.stroke * A.nestedStroke
      padding = Math.max(padding, stroke / 2 + 1)
    }
    const stats: PaintStats = { paths: 0, culled: 0, tiles: 1, pixels: layout.pixels, ms: 0, backend: 'webgl2', drawCalls: 0, gpuMs: this.timer ? 0 : undefined, overviewPaths: 0, firstContentMs: 0, batchWaitMs: 0, batchSubmitMs: 0, frameWaits: 0, taskWaits: 0 }
    const tile = { x: 0, y: 0, width: view.width, height: view.height, pixelsW: width / ss, pixelsH: height / ss }
    let count = 0, work = 0
    const flush = async () => {
      if (!count || !current()) return false
      // JS fills this.data while the previous batch reads its separate GL
      // buffer. Only the next upload needs that fence, so the work overlaps.
      if (!await this.finishBatch(current)) return false
      const waitingAt = performance.now()
      const allowed = await this.schedule.beforeSubmit(current, !!this.timer)
      stats.batchWaitMs! += performance.now() - waitingAt
      stats.frameWaits = this.schedule.frameWaits; stats.taskWaits = this.schedule.taskWaits
      if (!allowed) return false
      const submittedAt = performance.now()
      const query = this.timer ? gl.createQuery() : null
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, count * STRIDE))
      if (query) gl.beginQuery(this.timer!.TIME_ELAPSED_EXT, query)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count)
      if (query) gl.endQuery(this.timer!.TIME_ELAPSED_EXT)
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush()
      if (!sync) { if (query) gl.deleteQuery(query); throw new Error('GPU fence unavailable') }
      this.inFlight = { sync, query, stats }
      stats.drawCalls!++; count = 0; work = 0
      stats.batchSubmitMs! += performance.now() - submittedAt
      return true
    }
    const draw = async (maxDepth: number) => {
      const stack = [{ uses: request.plan.roots, i: 0, t: IDENTITY }]
      while (stack.length) {
        const f = stack[stack.length - 1]
        if (f.i >= f.uses.length) { stack.pop(); continue }
        const use = f.uses[f.i++], d = defs.get(use.ref)
        if (!d || d.depth > maxDepth) continue
        const t: Transform = compose(f.t, use), scale = Math.hypot(t.a, t.b)
        if (!Number.isFinite(scale) || scale < 1e-10 || scale > 1e6 || !Number.isFinite(t.x) || !Number.isFinite(t.y) || Math.max(Math.abs(t.x), Math.abs(t.y)) > 4096)
          throw new GpuFrameUnsupported('GPU placement exceeds precision envelope')
        if (!intersectsTile(t, d.extent, view, tile, padding)) { stats.culled++; continue }
        const aa = Math.abs(t.a), ab = Math.abs(t.b), p = view.ppu * ratio, halo = 2 * (aa + ab) * ratio / scale
        for (const path of d.paths) {
          if (!path.pieces) continue
          // Instance count alone does not bound fill cost: a large circle's
          // bounding quad can cover the whole framebuffer. Budget its clipped
          // area and distance pieces too, before queueing another instance.
          const aabbW = (aa * path.bw + ab * path.bh) * p + path.pad * halo
          const aabbH = (ab * path.bw + aa * path.bh) * p + path.pad * halo
          const cost = Math.min(width, aabbW) * Math.min(height, aabbH) * path.pieces
          if (count && work + cost > this.pixelBudget && !await flush()) return false
          work += cost
          const at = count++ * STRIDE, a = this.data
          a[at] = t.a; a[at + 1] = t.b; a[at + 2] = t.x; a[at + 3] = t.y
          a[at + 4] = path.index; a[at + 5] = t.w ?? 1; a[at + 6] = path.alpha; a[at + 7] = path.stroke
          a[at + 8] = path.ink[0]; a[at + 9] = path.ink[1]; a[at + 10] = path.ink[2]; a[at + 11] = path.ink[3]
          a[at + 12] = path.from; a[at + 13] = path.to
          if (maxDepth === Infinity) stats.paths++; else stats.overviewPaths!++
          if (count >= this.batch && !await flush()) return false
        }
        if (d.children.length) stack.push({ uses: d.children, i: 0, t })
      }
      return !count || await flush()
    }
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (overview) {
      if (!await draw(1) || !await this.finishBatch(current)) return
      present(this.canvas, true); stats.firstContentMs = performance.now() - began
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    if (!await draw(Infinity) || !await this.finishBatch(current) || !current()) return
    present(this.canvas, false)
    stats.ms = performance.now() - began; stats.firstContentMs ||= stats.ms
    stats.frameWaits = this.schedule.frameWaits; stats.taskWaits = this.schedule.taskWaits
    return stats
  }

  dispose() {
    const gl = this.gl
    this.schedule.dispose()
    if (this.inFlight) { gl.deleteSync(this.inFlight.sync); if (this.inFlight.query) gl.deleteQuery(this.inFlight.query); this.inFlight = undefined }
    gl.deleteTexture(this.texture); gl.deleteBuffer(this.buffer); gl.deleteVertexArray(this.vao); gl.deleteProgram(this.program)
    this.canvas.width = this.canvas.height = 1; this.prepared = undefined
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
