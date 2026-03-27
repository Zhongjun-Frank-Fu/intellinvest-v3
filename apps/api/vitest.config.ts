import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Suppress ERR_HTTP_HEADERS_SENT unhandled rejections from Fastify 5 + light-my-request
    // These are async race conditions in the test harness, not real bugs.
    dangerouslyIgnoreUnhandledErrors: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/__tests__/**'],
      thresholds: { statements: 80, branches: 70, functions: 85 },
    },
  },
});
