/**
 * T-011: OpenTelemetry abstraction — zero-overhead when disabled.
 *
 * Provides a lightweight Telemetry interface wrapping tracing and metrics.
 * When OTEL_ENABLED=false (the default), all methods are no-ops with zero
 * allocation overhead.
 *
 * When OTEL_ENABLED=true, uses @opentelemetry/api (lightweight API-only
 * package) for real traces and metrics. The actual exporter SDK is expected
 * to be configured externally (e.g., via @opentelemetry/sdk-node in the
 * entrypoint or via auto-instrumentation agent).
 */

// ── Public Interfaces ──

export interface Span {
  setAttribute(key: string, value: string | number): void;
  setStatus(status: { code: SpanStatusCode; message?: string }): void;
  end(): void;
}

export enum SpanStatusCode {
  UNSET = 0,
  OK = 1,
  ERROR = 2,
}

export interface Counter {
  add(value: number, attributes?: Record<string, string>): void;
}

export interface Histogram {
  record(value: number, attributes?: Record<string, string>): void;
}

export interface Tracer {
  /** Start a named span and return it. Caller must call span.end(). */
  startSpan(name: string, attributes?: Record<string, string>): Span;
  /** Wrap an async function in a named span (convenience). */
  withSpan<T>(name: string, fn: (span: Span) => Promise<T>, attributes?: Record<string, string>): Promise<T>;
}

export interface Meter {
  createCounter(name: string): Counter;
  createHistogram(name: string): Histogram;
  /** Legacy convenience — increment a counter by name. */
  incrementCounter(name: string, labels?: Record<string, string>): void;
  /** Legacy convenience — record a duration measurement. */
  recordDuration(name: string, ms: number): void;
}

export interface Telemetry {
  tracer: Tracer;
  meter: Meter;
}

// ── No-op Implementation ──

const noopSpan: Span = {
  setAttribute(_key: string, _value: string | number): void { /* no-op */ },
  setStatus(_status: { code: SpanStatusCode; message?: string }): void { /* no-op */ },
  end(): void { /* no-op */ },
};

const noopCounter: Counter = {
  add(_value: number, _attributes?: Record<string, string>): void { /* no-op */ },
};

const noopHistogram: Histogram = {
  record(_value: number, _attributes?: Record<string, string>): void { /* no-op */ },
};

const noopTracer: Tracer = {
  startSpan(_name: string, _attributes?: Record<string, string>): Span {
    return noopSpan;
  },
  async withSpan<T>(_name: string, fn: (span: Span) => Promise<T>, _attributes?: Record<string, string>): Promise<T> {
    return fn(noopSpan);
  },
};

const noopMeter: Meter = {
  createCounter(_name: string): Counter {
    return noopCounter;
  },
  createHistogram(_name: string): Histogram {
    return noopHistogram;
  },
  incrementCounter(_name: string, _labels?: Record<string, string>): void { /* no-op */ },
  recordDuration(_name: string, _ms: number): void { /* no-op */ },
};

const noopTelemetry: Telemetry = {
  tracer: noopTracer,
  meter: noopMeter,
};

/** Returns a stub Telemetry where every method is a no-op. */
export function createNoopTelemetry(): Telemetry {
  return noopTelemetry;
}

// ── Real OTel Implementation ──

/**
 * Creates a Telemetry backed by @opentelemetry/api.
 *
 * This uses only the lightweight API package (~50KB). The actual SDK/exporter
 * must be configured separately (e.g., via OTEL_EXPORTER_OTLP_ENDPOINT env var
 * read by @opentelemetry/sdk-node, or via auto-instrumentation).
 *
 * If @opentelemetry/api is not installed, falls back to no-op with a warning.
 */
async function createOtelTelemetry(serviceName: string): Promise<Telemetry> {
  try {
    // Dynamic import — no build-time dependency required.
    // Use variable to prevent TypeScript from resolving the module at compile time.
    const otelModuleId = '@opentelemetry/api';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const otelApi: any = await import(/* webpackIgnore: true */ otelModuleId);

    const tracer = otelApi.trace.getTracer(serviceName);
    const meter = otelApi.metrics.getMeter(serviceName);

    // Cache counters/histograms to avoid re-creation
    const counters = new Map<string, Counter>();
    const histograms = new Map<string, Histogram>();

    const wrappedTracer: Tracer = {
      startSpan(name: string, attributes?: Record<string, string>): Span {
        const otelSpan = tracer.startSpan(name, attributes ? { attributes } : undefined);
        return {
          setAttribute(key: string, value: string | number): void {
            otelSpan.setAttribute(key, value);
          },
          setStatus(status: { code: SpanStatusCode; message?: string }): void {
            // SpanStatusCode values align: UNSET=0, OK=1, ERROR=2
            otelSpan.setStatus({
              code: status.code,
              message: status.message,
            });
          },
          end(): void {
            otelSpan.end();
          },
        };
      },

      async withSpan<T>(name: string, fn: (span: Span) => Promise<T>, attributes?: Record<string, string>): Promise<T> {
        const span = this.startSpan(name, attributes);
        try {
          const result = await fn(span);
          span.setStatus({ code: SpanStatusCode.OK });
          return result;
        } catch (err) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        } finally {
          span.end();
        }
      },
    };

    const getOrCreateCounter = (name: string): Counter => {
      let c = counters.get(name);
      if (!c) {
        const otelCounter = meter.createCounter(name);
        c = { add: (v, attrs) => otelCounter.add(v, attrs) };
        counters.set(name, c);
      }
      return c;
    };

    const getOrCreateHistogram = (name: string): Histogram => {
      let h = histograms.get(name);
      if (!h) {
        const otelHistogram = meter.createHistogram(name);
        h = { record: (v, attrs) => otelHistogram.record(v, attrs) };
        histograms.set(name, h);
      }
      return h;
    };

    const wrappedMeter: Meter = {
      createCounter: getOrCreateCounter,
      createHistogram: getOrCreateHistogram,
      incrementCounter(name: string, labels?: Record<string, string>): void {
        getOrCreateCounter(name).add(1, labels);
      },
      recordDuration(name: string, ms: number): void {
        getOrCreateHistogram(name).record(ms);
      },
    };

    return { tracer: wrappedTracer, meter: wrappedMeter };
  } catch {
    console.warn(
      '[telemetry] @opentelemetry/api not installed — falling back to no-op. ' +
      'Install with: pnpm add @opentelemetry/api',
    );
    return noopTelemetry;
  }
}

// ── OTel SDK Initialization ──

/**
 * Initialize the OpenTelemetry Node SDK for tracing + metrics export.
 *
 * MUST be called before any HTTP/Fastify imports for auto-instrumentation
 * to hook into Node's module loading.
 *
 * When OTEL_ENABLED=false (default), this is a no-op.
 */
export async function initOtel(env: {
  OTEL_ENABLED?: boolean;
  OTEL_EXPORTER_ENDPOINT?: string;
  SERVICE_NAME?: string;
}): Promise<void> {
  if (!env.OTEL_ENABLED) return;

  const serviceName = env.SERVICE_NAME ?? 'intellinvest-api';
  const endpoint = env.OTEL_EXPORTER_ENDPOINT ?? 'http://localhost:4318';

  try {
    const sdkModuleId = '@opentelemetry/sdk-node';
    const resourceModuleId = '@opentelemetry/resources';
    const semconvModuleId = '@opentelemetry/semantic-conventions';
    const otlpTraceModuleId = '@opentelemetry/exporter-trace-otlp-http';
    const otlpMetricsModuleId = '@opentelemetry/exporter-metrics-otlp-http';
    const autoModuleId = '@opentelemetry/auto-instrumentations-node';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [sdkMod, resourceMod, semconvMod, traceMod, metricsMod, autoMod]: any[] = await Promise.all([
      import(/* webpackIgnore: true */ sdkModuleId),
      import(/* webpackIgnore: true */ resourceModuleId),
      import(/* webpackIgnore: true */ semconvModuleId),
      import(/* webpackIgnore: true */ otlpTraceModuleId),
      import(/* webpackIgnore: true */ otlpMetricsModuleId),
      import(/* webpackIgnore: true */ autoModuleId),
    ]);

    const resource = new resourceMod.Resource({
      [semconvMod.ATTR_SERVICE_NAME ?? 'service.name']: serviceName,
    });

    const sdk = new sdkMod.NodeSDK({
      resource,
      traceExporter: new traceMod.OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
      metricReader: new metricsMod.OTLPMetricExporter({ url: `${endpoint}/v1/metrics` }),
      instrumentations: [autoMod.getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false },
      })],
    });

    sdk.start();
    console.info(`[telemetry] OTel SDK started — service: ${serviceName}, exporter: ${endpoint}`);

    // Graceful shutdown
    process.on('SIGTERM', () => {
      sdk.shutdown().catch(console.error);
    });
  } catch (err) {
    console.warn(
      '[telemetry] OTel SDK init failed — tracing disabled. Install OTel packages to enable.',
      err instanceof Error ? err.message : err,
    );
  }
}

// ── Factory ──

/**
 * Create the Telemetry instance based on environment config.
 *
 * When OTEL_ENABLED=true, attempts to use @opentelemetry/api.
 * Falls back to no-op if the package is not installed or on any error.
 */
export function createTelemetry(env: {
  OTEL_ENABLED?: boolean;
  OTEL_EXPORTER_ENDPOINT?: string;
  SERVICE_NAME?: string;
}): Telemetry {
  if (!env.OTEL_ENABLED) {
    return noopTelemetry;
  }

  const endpoint = env.OTEL_EXPORTER_ENDPOINT ?? '(default)';
  const serviceName = env.SERVICE_NAME ?? 'intellinvest-api';
  console.info(`[telemetry] OpenTelemetry enabled — service: ${serviceName}, exporter: ${endpoint}`);

  // Start async initialization. Return a proxy that delegates to the real
  // implementation once ready, or no-op in the meantime.
  let resolved: Telemetry = noopTelemetry;
  createOtelTelemetry(serviceName).then((t) => {
    resolved = t;
  }).catch(() => {
    // Already handled in createOtelTelemetry
  });

  // Proxy that delegates to whichever implementation is active
  return {
    get tracer() { return resolved.tracer; },
    get meter() { return resolved.meter; },
  };
}
