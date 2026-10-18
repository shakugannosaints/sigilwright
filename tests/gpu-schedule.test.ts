import { expect, it } from 'vitest'
import { GpuFrameSchedule } from '../src/ui/sigil/gpu-schedule'

function setup() {
  let time = 0, frames = 0, tasks = 0
  const budget = new GpuFrameSchedule({ now: () => time, frame: async () => { frames++; time += 16.7 }, task: async () => { tasks++; time += .25 }, poll: async () => { time += 1 } })
  return { budget, elapsed: (ms: number) => { time += ms }, get frames() { return frames }, get tasks() { return tasks } }
}

it('admits several completed batches within a frame, then yields on cumulative GPU work', async () => {
  const x = setup()
  for (let i = 0; i < 3; i++) { expect(await x.budget.beforeSubmit(() => true, true)).toBe(true); x.budget.record(1) }
  expect(x.frames).toBe(0); expect(x.tasks).toBe(3)
  await x.budget.beforeSubmit(() => true, true)
  expect(x.frames).toBe(1)
})

it('bounds CPU preparation, fast zero-time batches and unsignalled fence polling', async () => {
  const x = setup(); x.elapsed(6.1)
  await x.budget.beforeSubmit(() => true, true); expect(x.frames).toBe(1)
  x.budget.begin()
  for (let i = 0; i < 8; i++) { await x.budget.beforeSubmit(() => true, true); x.budget.record(0) }
  await x.budget.beforeSubmit(() => true, true); expect(x.frames).toBe(2)
  x.budget.begin()
  await x.budget.wait(() => x.budget.frameWaits > 0, () => true)
  expect(x.budget.frameWaits).toBe(1); expect(x.budget.taskWaits).toBe(2)
})

it('keeps frame pacing without timer results and observes cancellation before polling', async () => {
  const x = setup()
  await x.budget.beforeSubmit(() => true, false)
  expect(x.frames).toBe(1); expect(x.tasks).toBe(0)
  x.budget.record(undefined)
  await x.budget.beforeSubmit(() => true, true)
  expect(x.frames).toBe(2)
  let polls = 0
  expect(await x.budget.wait(() => { polls++; return true }, () => false)).toBe(false)
  expect(polls).toBe(0)
})
