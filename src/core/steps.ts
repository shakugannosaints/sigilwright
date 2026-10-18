/** Synchronous callers and Workers consume the same exact computation. */
export function finishSteps<T>(steps: Generator<void, T>): T {
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}

/** Yield actual tasks so incoming edits/cancellation can run. A cancelled
 * iterator is closed, including its boundary scopes and unpublished caches. */
export async function sliceSteps<T>(steps: Generator<void, T>, current: () => boolean, progress?: (ms: number) => void): Promise<{ value: T } | undefined> {
  const channel = typeof MessageChannel === 'function' ? new MessageChannel() : undefined
  let resume: (() => void) | undefined
  let turns = 0
  if (channel) channel.port1.onmessage = () => { const callback = resume; resume = undefined; callback?.() }
  const pause = () => new Promise<void>(resolve => {
    // A perpetually ready port can starve timer/parent queues on some hosts.
    // Periodically enter the timer queue too, without nesting timer-only loops.
    if (channel && ++turns % 8 !== 0) { resume = resolve; channel.port2.postMessage(null) }
    else setTimeout(resolve, 0)
  })
  let done = false, reported = performance.now()
  try {
    while (current()) {
      const start = performance.now()
      do {
        const next = steps.next()
        if (next.done) { done = true; return current() ? { value: next.value } : undefined }
      } while (current() && performance.now() - start < 6)
      const now = performance.now()
      if (now - reported >= 250) { progress?.(now - start); reported = now }
      await pause()
    }
  } finally {
    try { if (!done) steps.return(undefined as never) }
    finally { channel?.port1.close(); channel?.port2.close() }
  }
}
