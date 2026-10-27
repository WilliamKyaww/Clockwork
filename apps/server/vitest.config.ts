import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'server',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
    // node:sqlite is experimental in Node 24; keep test output readable.
    env: { NODE_NO_WARNINGS: '1' },
  },
});
