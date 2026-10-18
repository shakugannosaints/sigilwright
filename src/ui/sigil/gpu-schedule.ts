interface ScheduleOptions { now?: () => number; frame?: () => Promise<void>; task?: () => Promise<void>; poll?: () => Promise<void> }
const nextFrame = () => new Promise<void>(resolve => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 16))

/** One completed batch at a time, with a shared budget across a frame's batches.
 * Unknown/disjoint GPU timing keeps the conservative one-batch-per-frame path. */
export class GpuFrameSchedule {
  private now: () => number
  private frame: () => Promise<void>
  private task: () => Promise<void>
  private poll: () => Promise<void>
  private channel?: MessageChannel
  private pending: (() => void)[] = []
  private started = 0
  private gpuMs = 0
  private batches = 0
  frameWaits = 0
  taskWaits = 0

  constructor(options: ScheduleOptions = {}) {
    this.now = options.now ?? (() => performance.now()); this.frame = options.frame ?? nextFrame
    this.poll = options.poll ?? (() => new Promise(resolve => setTimeout(resolve, 1)))
    if (options.task) this.task = options.task
    else if (typeof MessageChannel === 'function') {
      this.channel = new MessageChannel()
      this.channel.port1.onmessage = () => this.pending.shift()?.()
      this.task = () => new Promise(resolve => { this.pending.push(resolve); this.channel!.port2.postMessage(null) })
    } else this.task = () => new Promise(resolve => setTimeout(resolve, 0))
    this.begin()
  }

  begin() { this.started = this.now(); this.gpuMs = this.batches = this.frameWaits = this.taskWaits = 0 }
  record(ms?: number) { this.batches++; this.gpuMs += ms !== undefined && Number.isFinite(ms) && ms >= 0 ? ms : 3 }

  private async pauseFrame() {
    this.frameWaits++; await this.frame()
    this.started = this.now(); this.gpuMs = this.batches = 0
  }
  async beforeSubmit(current: () => boolean, measured: boolean): Promise<boolean> {
    if (!current()) return false
    if (!measured || this.gpuMs >= 3 || this.batches >= 8 || this.now() - this.started >= 6) await this.pauseFrame()
    else { this.taskWaits++; await this.task() }
    return current()
  }
  async wait(ready: () => boolean, current: () => boolean): Promise<boolean> {
    // CPU preparation usually hides device latency. If the command buffer is
    // still travelling to the GPU process, allow at most two 1 ms polls before
    // falling back to frames. Port tasks reset timer nesting between batches.
    if (!current()) return false
    if (ready()) return true
    for (let attempt = 0; attempt < 2; attempt++) {
      this.taskWaits++; await this.task(); await this.poll()
      if (!current()) return false
      if (ready()) return true
    }
    while (current()) {
      await this.pauseFrame()
      if (!current()) return false
      if (ready()) return true
    }
    return false
  }

  dispose() { this.channel?.port1.close(); this.channel?.port2.close(); for (const resolve of this.pending.splice(0)) resolve() }
}
