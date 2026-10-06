import { defineConfig } from 'vitest/config'

// Deliberate characterization of current bugs, separate from normal regression gates.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['docs/reviews/2026-10-06/core-sharing/baseline.test.ts'],
  },
})
