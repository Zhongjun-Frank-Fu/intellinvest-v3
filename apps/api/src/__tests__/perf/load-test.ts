/**
 * IntelliInvest API Load Test
 *
 * Lightweight load testing script using Fastify's app.inject() — no network
 * overhead, no external dependencies. Measures p50, p95, p99 latencies.
 *
 * Usage:
 *   pnpm test:perf
 *   npx tsx src/__tests__/perf/load-test.ts
 */

import { createFullTestApp, registerAndLogin } from '../helpers/test-app.js';
import type { FastifyInstance } from 'fastify';

// ─── Percentile helpers ────────────────────────────────────────

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function calcStats(latencies: number[]) {
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
  };
}

// ─── Request runner ────────────────────────────────────────────

interface InjectOpts {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  payload?: unknown;
}

async function timedInject(app: FastifyInstance, opts: InjectOpts): Promise<{ ms: number; ok: boolean }> {
  const start = performance.now();
  const res = await app.inject(opts);
  const ms = performance.now() - start;
  return { ms, ok: res.statusCode >= 200 && res.statusCode < 400 };
}

async function runConcurrent(
  app: FastifyInstance,
  opts: InjectOpts,
  count: number,
): Promise<{ latencies: number[]; errors: number }> {
  const promises = Array.from({ length: count }, () => timedInject(app, opts));
  const results = await Promise.all(promises);
  const latencies = results.map((r) => r.ms);
  const errors = results.filter((r) => !r.ok).length;
  return { latencies, errors };
}

async function runSequential(
  app: FastifyInstance,
  makeOpts: (i: number) => InjectOpts,
  count: number,
): Promise<{ latencies: number[]; errors: number }> {
  const latencies: number[] = [];
  let errors = 0;
  for (let i = 0; i < count; i++) {
    const result = await timedInject(app, makeOpts(i));
    latencies.push(result.ms);
    if (!result.ok) errors++;
  }
  return { latencies, errors };
}

// ─── Result types ──────────────────────────────────────────────

interface PhaseResult {
  name: string;
  p50: number;
  p95: number;
  p99: number;
  errors: number;
  total: number;
}

// ─── Table renderer ────────────────────────────────────────────

function fmtMs(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function pad(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length);
}

function padLeft(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : ' '.repeat(len - str.length) + str;
}

function printResults(results: PhaseResult[]) {
  const colW = { name: 14, p50: 7, p95: 7, p99: 7, errors: 14 };
  const totalW = colW.name + colW.p50 + colW.p95 + colW.p99 + colW.errors + 6; // 6 for borders

  console.log('');
  console.log('\u2554' + '\u2550'.repeat(totalW) + '\u2557');
  console.log('\u2551' + pad('          IntelliInvest API Load Test', totalW) + '\u2551');
  console.log(
    '\u2560' +
      '\u2550'.repeat(colW.name) + '\u2566' +
      '\u2550'.repeat(colW.p50) + '\u2566' +
      '\u2550'.repeat(colW.p95) + '\u2566' +
      '\u2550'.repeat(colW.p99) + '\u2566' +
      '\u2550'.repeat(colW.errors) +
      '\u2563',
  );
  console.log(
    '\u2551' + pad(' Endpoint', colW.name) +
    '\u2551' + pad('  p50', colW.p50) +
    '\u2551' + pad('  p95', colW.p95) +
    '\u2551' + pad('  p99', colW.p99) +
    '\u2551' + pad(' Errors', colW.errors) +
    '\u2551',
  );
  console.log(
    '\u2560' +
      '\u2550'.repeat(colW.name) + '\u256C' +
      '\u2550'.repeat(colW.p50) + '\u256C' +
      '\u2550'.repeat(colW.p95) + '\u256C' +
      '\u2550'.repeat(colW.p99) + '\u256C' +
      '\u2550'.repeat(colW.errors) +
      '\u2563',
  );

  for (const r of results) {
    console.log(
      '\u2551' + pad(` ${r.name}`, colW.name) +
      '\u2551' + padLeft(fmtMs(r.p50) + ' ', colW.p50) +
      '\u2551' + padLeft(fmtMs(r.p95) + ' ', colW.p95) +
      '\u2551' + padLeft(fmtMs(r.p99) + ' ', colW.p99) +
      '\u2551' + pad(` ${r.errors}/${r.total}`, colW.errors) +
      '\u2551',
    );
  }

  console.log(
    '\u255A' +
      '\u2550'.repeat(colW.name) + '\u2569' +
      '\u2550'.repeat(colW.p50) + '\u2569' +
      '\u2550'.repeat(colW.p95) + '\u2569' +
      '\u2550'.repeat(colW.p99) + '\u2569' +
      '\u2550'.repeat(colW.errors) +
      '\u255D',
  );
  console.log('');
}

// ─── Main ──────────────────────────────────────────────────────

async function main() {
  console.log('[load-test] Initializing test app...');
  const { app } = await createFullTestApp({ withAI: true });

  // Register a test user for authenticated endpoints
  const { token } = await registerAndLogin(app, 'loadtest@example.com', 'password12345', 'Load Tester');
  const authHeaders = { authorization: `Bearer ${token}` };

  const results: PhaseResult[] = [];

  // ─── Phase 1: Health — 100 concurrent GET /v3/health ─────
  console.log('[load-test] Phase 1: Health (100 concurrent)...');
  {
    const { latencies, errors } = await runConcurrent(app, { method: 'GET', url: '/v3/health' }, 100);
    const stats = calcStats(latencies);
    results.push({ name: 'Health', ...stats, errors, total: 100 });
  }

  // ─── Phase 2: Auth — 50 sequential POST /v3/identity/login ─
  console.log('[load-test] Phase 2: Auth (50 sequential)...');
  {
    const { latencies, errors } = await runSequential(
      app,
      () => ({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'loadtest@example.com', password: 'password12345' },
      }),
      50,
    );
    const stats = calcStats(latencies);
    results.push({ name: 'Login', ...stats, errors, total: 50 });
  }

  // ─── Phase 3: Read — 100 concurrent GET /v3/strategies/goals ─
  console.log('[load-test] Phase 3: Read (100 concurrent)...');
  {
    const { latencies, errors } = await runConcurrent(
      app,
      { method: 'GET', url: '/v3/strategies/goals', headers: authHeaders },
      100,
    );
    const stats = calcStats(latencies);
    results.push({ name: 'Goals (read)', ...stats, errors, total: 100 });
  }

  // ─── Phase 4: Write — 50 sequential POST /v3/strategies/goals ─
  console.log('[load-test] Phase 4: Write (50 sequential)...');
  {
    const { latencies, errors } = await runSequential(
      app,
      (i) => ({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: authHeaders,
        payload: {
          title: `Load Test Goal ${i}`,
          description: `Performance test goal number ${i}`,
          target_amount: '100000',
          target_date: '2027-12-31',
          priority: 3,
        },
      }),
      50,
    );
    const stats = calcStats(latencies);
    results.push({ name: 'Goals (write)', ...stats, errors, total: 50 });
  }

  // ─── Phase 5: Market — 100 concurrent GET /v3/market/state ─
  console.log('[load-test] Phase 5: Market (100 concurrent)...');
  {
    const { latencies, errors } = await runConcurrent(
      app,
      { method: 'GET', url: '/v3/market/state', headers: authHeaders },
      100,
    );
    const stats = calcStats(latencies);
    results.push({ name: 'Market state', ...stats, errors, total: 100 });
  }

  // ─── Print results ──────────────────────────────────────────
  printResults(results);

  // Exit summary
  const totalErrors = results.reduce((sum, r) => sum + r.errors, 0);
  const maxP95 = Math.max(...results.map((r) => r.p95));
  console.log(`Total errors: ${totalErrors}`);
  console.log(`Max p95 latency: ${fmtMs(maxP95)}`);

  if (totalErrors > 0) {
    console.log('[load-test] WARN: Some requests had errors.');
  }
  if (maxP95 > 100) {
    console.log('[load-test] WARN: p95 exceeded 100ms threshold.');
  }

  await app.close();
  console.log('[load-test] Done.');
}

main().catch((err) => {
  console.error('[load-test] Fatal error:', err);
  process.exit(1);
});
