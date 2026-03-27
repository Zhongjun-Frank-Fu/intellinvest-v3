/**
 * T-011: OpenTelemetry HTTP instrumentation plugin.
 *
 * Creates a span for each request with standard HTTP attributes and records
 * request duration. When telemetry is disabled (noop), all calls are zero-cost.
 */
import type { FastifyInstance } from 'fastify';
import type { Telemetry } from '../utils/telemetry.js';
import { SpanStatusCode } from '../utils/telemetry.js';

export async function otelPlugin(app: FastifyInstance, telemetry: Telemetry) {
  // Pre-create meters to avoid per-request allocation
  const httpRequestsTotal = telemetry.meter.createCounter('http.requests.total');
  const httpRequestDuration = telemetry.meter.createHistogram('http.request.duration_ms');

  app.addHook('onRequest', async (request) => {
    // Record start time for duration calculation
    request.otelStartTime = performance.now();

    // Start a span for this request
    const route = request.routeOptions?.url ?? request.url;
    request.otelSpan = telemetry.tracer.startSpan(`HTTP ${request.method} ${route}`, {
      'http.method': request.method,
      'http.url': request.url,
      'http.route': route,
    });
  });

  app.addHook('onResponse', async (request, reply) => {
    const durationMs = performance.now() - (request.otelStartTime ?? performance.now());
    const route = request.routeOptions?.url ?? request.url;
    const method = request.method;
    const statusCode = reply.statusCode;

    // Set final span attributes and close
    const span = request.otelSpan;
    if (span) {
      span.setAttribute('http.status_code', statusCode);
      span.setAttribute('http.response_time_ms', Math.round(durationMs));
      span.setStatus({
        code: statusCode >= 400 ? SpanStatusCode.ERROR : SpanStatusCode.OK,
        message: statusCode >= 400 ? `HTTP ${statusCode}` : undefined,
      });
      span.end();
    }

    // Record metrics
    const attrs = { 'http.method': method, 'http.route': route, 'http.status_code': String(statusCode) };
    httpRequestsTotal.add(1, attrs);
    httpRequestDuration.record(Math.round(durationMs), attrs);
  });
}

declare module 'fastify' {
  interface FastifyRequest {
    otelStartTime?: number;
    otelSpan?: import('../utils/telemetry.js').Span;
  }
}
