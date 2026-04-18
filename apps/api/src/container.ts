import { createDb, type DatabaseClient } from '@intellinvest/domain';
import { InProcessEventBus, PersistingEventBus, type IEventBus } from '@intellinvest/domain/events';
import {
  UserRepository,
  GoalRepository,
  StrategyRepository,
  DailyTaskRepository,
  PortfolioRepository,
  TacticRepository,
  ExecutionRepository,
  MarketRepository,
  NotificationRepository,
  ReportRepository,
  ConnectorRepository,
  SettingsRepository,
  CommunityRepository,
  MemoryRepository,
  ConversationRepository,
  // Data Architecture v0.2
  OhlcvRepository,
  FinancialsRepository,
  CompanyProfileRepository,
  AnalystRatingRepository,
  EarningsCalendarRepository,
  EconomicIndicatorRepository,
  EventRepository,
  PortfolioSnapshotRepository,
  PromptRepository,
  FeatureFlagRepository,
  AuditRepository,
  AiTaskRunRepository,
  EvalRepository,
  SemanticContextRepository,
} from '@intellinvest/domain/repositories';
import { parseEnv, createDbConfig, type Env } from '@intellinvest/config';
import {
  AIOrchestrator,
  ProviderRegistry,
  AnthropicProvider,
  OpenAIProvider,
  createDefaultPromptRegistry,
  TokenTracker,
  BudgetChecker,
} from '@intellinvest/ai';
import { type BrokerAdapter, createBrokerAdapter, type MarketAdapterManager, createMarketAdapterManager } from '@intellinvest/connectors';
import { createStreamBus, type StreamBus } from '@intellinvest/streaming';
import { InMemorySessionStore, type ISessionStore } from '@intellinvest/domain/session';
import { InMemoryTokenBudget, type ITokenBudget } from '@intellinvest/domain/budget';
import { RateLimiter, type IRateLimiter } from './utils/rate-limiter.js';
import { InMemoryRevocationStore, type ITokenRevocationStore } from './utils/token-revocation.js';
import { InMemoryAiTaskQueue, type IAiTaskQueue } from './utils/ai-task-queue.js';
import { createTelemetry, type Telemetry } from './utils/telemetry.js';
import { createAppLogger, toMinimalLogger } from './utils/logger.js';
import { AnomalyEngine } from './services/anomaly-engine.js';
import { MetricEngine } from './services/metrics/metric-engine.js';
import { MarketDataGateway, createMarketDataGateway } from './services/market-data-gateway.js';
import { MarketCache } from './utils/market-cache.js';

export interface Container {
  env: Env;
  db: DatabaseClient;
  eventBus: IEventBus;
  userRepo: UserRepository;
  goalRepo: GoalRepository;
  strategyRepo: StrategyRepository;
  dailyTaskRepo: DailyTaskRepository;
  portfolioRepo: PortfolioRepository;
  tacticRepo: TacticRepository;
  executionRepo: ExecutionRepository;
  marketRepo: MarketRepository;
  notificationRepo: NotificationRepository;
  reportRepo: ReportRepository;
  connectorRepo: ConnectorRepository;
  settingsRepo: SettingsRepository;
  communityRepo: CommunityRepository;
  memoryRepo: MemoryRepository;
  conversationRepo: ConversationRepository;
  // Data Architecture v0.2
  ohlcvRepo: OhlcvRepository;
  financialsRepo: FinancialsRepository;
  companyProfileRepo: CompanyProfileRepository;
  analystRatingRepo: AnalystRatingRepository;
  earningsCalendarRepo: EarningsCalendarRepository;
  economicIndicatorRepo: EconomicIndicatorRepository;
  eventRepo: EventRepository;
  portfolioSnapshotRepo: PortfolioSnapshotRepository;
  promptRepo: PromptRepository;
  featureFlagRepo: FeatureFlagRepository;
  auditRepo: AuditRepository;
  aiTaskRunRepo: AiTaskRunRepository;
  evalRepo: EvalRepository;
  semanticContextRepo: SemanticContextRepository;
  orchestrator?: AIOrchestrator;
  aiTaskQueue: IAiTaskQueue;
  broker: BrokerAdapter;
  marketAdapters: MarketAdapterManager;
  /** Shared L1 cache for market data (LRU + TTL). Injected so routes + gateway + sync share one instance. */
  marketCache: MarketCache;
  /** Unified entrypoint for all market data reads/writes with freshness contract. */
  marketDataGateway: MarketDataGateway;
  aiRateLimiter: IRateLimiter;
  revocationStore?: ITokenRevocationStore;
  sessionStore: ISessionStore;
  tokenBudget: ITokenBudget;
  streamBus: StreamBus;
  telemetry: Telemetry;
  anomalyEngine?: AnomalyEngine;
  metricEngine?: MetricEngine;
  // P04 consumers (optional, enabled by FF flags)
  alertConsumer?: import('./consumers/alert-consumer.js').AlertConsumer;
  userProfileConsumer?: import('./consumers/user-profile-consumer.js').UserProfileConsumer;
  // P02 services (optional, enabled by FF flags)
  sessionService?: import('./services/session/session-service.js').SessionService;
  orchestratorService?: import('./services/orchestrator/orchestrator-service.js').OrchestratorService;
  // Card Pipeline V2 (FEAT-15, FF_CARD_PIPELINE_V2)
  cardOrchestrator?: import('./modules/chat/pipeline/card-orchestrator.js').CardOrchestrator;
  resolverRegistry?: import('./modules/chat/resolvers/index.js').IResolverRegistry;
  formStore?: import('./modules/chat/form-cage.js').IFormStore;
  marketDataLayer?: import('./modules/chat/market-data-resolver.js').IMarketDataLayer;
}

export async function createContainer(
  envOverride?: Record<string, string | undefined>,
): Promise<Container> {
  const env = parseEnv(envOverride);
  const telemetry = createTelemetry(env);
  const dbConfig = createDbConfig(env);
  const db = createDb(dbConfig);
  // Data Architecture v0.2 — new repos
  const ohlcvRepo = new OhlcvRepository(db);
  const financialsRepo = new FinancialsRepository(db);
  const companyProfileRepo = new CompanyProfileRepository(db);
  const analystRatingRepo = new AnalystRatingRepository(db);
  const earningsCalendarRepo = new EarningsCalendarRepository(db);
  const economicIndicatorRepo = new EconomicIndicatorRepository(db);
  const eventRepo = new EventRepository(db);
  const portfolioSnapshotRepo = new PortfolioSnapshotRepository(db);
  const promptRepo = new PromptRepository(db);
  const featureFlagRepo = new FeatureFlagRepository(db);
  const auditRepo = new AuditRepository(db);
  const aiTaskRunRepo = new AiTaskRunRepository(db);
  const evalRepo = new EvalRepository(db);
  const semanticContextRepo = new SemanticContextRepository(db);

  // Event bus — select implementation based on EVENT_BUS_IMPL (T-003)
  let innerBus: IEventBus;
  if (env.EVENT_BUS_IMPL === 'redis' && env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { RedisEventBus } = await import('@intellinvest/domain/events');
      const redisClient = new IORedis(env.REDIS_URL);
      innerBus = new RedisEventBus(redisClient as unknown as import('@intellinvest/domain/events').RedisLike);
    } catch {
      console.warn('[container] Redis event bus unavailable, falling back to in-process');
      innerBus = new InProcessEventBus();
    }
  } else {
    innerBus = new InProcessEventBus();
  }
  const eventBus = new PersistingEventBus(eventRepo, innerBus);

  const userRepo = new UserRepository(db);
  const goalRepo = new GoalRepository(db);
  const strategyRepo = new StrategyRepository(db);
  const dailyTaskRepo = new DailyTaskRepository(db);
  const portfolioRepo = new PortfolioRepository(db);
  const tacticRepo = new TacticRepository(db);
  const executionRepo = new ExecutionRepository(db);
  const marketRepo = new MarketRepository(db);
  const notificationRepo = new NotificationRepository(db);
  const reportRepo = new ReportRepository(db);
  const connectorRepo = new ConnectorRepository(db);
  const settingsRepo = new SettingsRepository(db);
  const communityRepo = new CommunityRepository(db);
  const memoryRepo = new MemoryRepository(db);
  const conversationRepo = new ConversationRepository(db);
  // Rate limiter — Redis-backed when REDIS_URL is set (T-002)
  let aiRateLimiter: IRateLimiter;
  if (env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { RedisRateLimiter } = await import('./utils/redis-rate-limiter.js');
      const redisClient = new IORedis(env.REDIS_URL);
      aiRateLimiter = new RedisRateLimiter(redisClient, env.AI_RATE_LIMIT_MAX, env.AI_RATE_LIMIT_WINDOW_MS);
    } catch {
      console.warn('[container] Redis rate limiter unavailable, falling back to in-memory');
      aiRateLimiter = new RateLimiter(env.AI_RATE_LIMIT_MAX, env.AI_RATE_LIMIT_WINDOW_MS);
    }
  } else {
    aiRateLimiter = new RateLimiter(env.AI_RATE_LIMIT_MAX, env.AI_RATE_LIMIT_WINDOW_MS);
  }

  // Token revocation store (T-004)
  let revocationStore: ITokenRevocationStore | undefined;
  if (env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { RedisRevocationStore } = await import('./utils/token-revocation.js');
      const redisClient = new IORedis(env.REDIS_URL);
      revocationStore = new RedisRevocationStore(redisClient);
    } catch {
      console.warn('[container] Redis revocation store unavailable, falling back to in-memory');
      revocationStore = new InMemoryRevocationStore();
    }
  } else {
    revocationStore = new InMemoryRevocationStore();
  }

  // Shared Pino logger (used by SessionStore, AnomalyEngine, pre-Fastify code)
  const appLogger = createAppLogger({
    level: env.LOG_LEVEL,
    serviceName: env.SERVICE_NAME,
    nodeEnv: env.NODE_ENV,
  });
  const consoleLogger = toMinimalLogger(appLogger);

  // P0-1: Session Store — Redis-backed with fallback (ADR-010)
  let sessionStore: ISessionStore;
  if (env.SESSION_STORE_DRIVER === 'redis' && env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { RedisSessionStore } = await import('@intellinvest/domain/session');
      const { WriteThroughSessionStore } = await import('@intellinvest/domain/session');
      const redisClient = new IORedis(env.REDIS_URL);
      const redisStore = new RedisSessionStore(redisClient, env.SESSION_STORE_TTL_MS);
      const memFallback = new InMemorySessionStore();
      const dbPersist = async (convId: string, state: unknown) => {
        await conversationRepo.updateSessionState(convId, JSON.stringify(state));
      };
      sessionStore = new WriteThroughSessionStore(redisStore, memFallback, dbPersist, consoleLogger);
    } catch {
      console.warn('[container] Redis session store unavailable, falling back to in-memory');
      sessionStore = new InMemorySessionStore();
    }
  } else {
    sessionStore = new InMemorySessionStore();
  }

  // P0-1: Token Budget — Redis-backed atomic counter (ADR-010)
  let tokenBudget: ITokenBudget;
  if (env.FF_REDIS_TOKEN_BUDGET && env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { RedisTokenBudget } = await import('@intellinvest/domain/budget');
      const redisClient = new IORedis(env.REDIS_URL);
      tokenBudget = new RedisTokenBudget(redisClient, env.AI_BUDGET_DAILY_TOKENS, env.AI_BUDGET_MONTHLY_TOKENS);
    } catch {
      console.warn('[container] Redis token budget unavailable, falling back to in-memory');
      tokenBudget = new InMemoryTokenBudget(env.AI_BUDGET_DAILY_TOKENS, env.AI_BUDGET_MONTHLY_TOKENS);
    }
  } else {
    tokenBudget = new InMemoryTokenBudget(env.AI_BUDGET_DAILY_TOKENS, env.AI_BUDGET_MONTHLY_TOKENS);
  }

  // v0.13 — StreamBus (InMemory for dev, Kafka for production)
  const streamBus = createStreamBus({
    driver: env.STREAM_BUS_DRIVER,
    brokers: env.KAFKA_BROKERS?.split(','),
    clientId: env.SERVICE_NAME,
  });

  // Wire up broker adapter based on BROKER_PROVIDER env var
  const broker = createBrokerAdapter({
    provider: env.BROKER_PROVIDER,
    alpaca: env.ALPACA_API_KEY
      ? { apiKey: env.ALPACA_API_KEY, secretKey: env.ALPACA_SECRET_KEY ?? '', baseUrl: env.ALPACA_BASE_URL }
      : undefined,
  });

  // Wire up market data adapters based on MARKET_DATA_PROVIDER env var
  const marketAdapters = createMarketAdapterManager({
    provider: env.MARKET_DATA_PROVIDER,
    fmp: env.FMP_API_KEY ? { apiKey: env.FMP_API_KEY } : undefined,
    twelveData: env.TWELVE_DATA_API_KEY ? { apiKey: env.TWELVE_DATA_API_KEY } : undefined,
    finnhub: env.FINNHUB_API_KEY ? { apiKey: env.FINNHUB_API_KEY } : undefined,
    alphaVantage: env.ALPHA_VANTAGE_API_KEY ? { apiKey: env.ALPHA_VANTAGE_API_KEY } : undefined,
    massive: env.MASSIVE_API_KEY ? { apiKey: env.MASSIVE_API_KEY } : undefined,
    marketaux: env.MARKETAUX_API_KEY ? { apiKey: env.MARKETAUX_API_KEY } : undefined,
    newsdata: env.NEWSDATA_API_KEY ? { apiKey: env.NEWSDATA_API_KEY } : undefined,
  });

  // Shared L1 cache and unified gateway for all market data access
  const marketCache = new MarketCache(500);
  const marketDataGateway = createMarketDataGateway({
    adapters: marketAdapters,
    marketRepo,
    ohlcvRepo,
    cache: marketCache,
    log: consoleLogger,
  });

  // Wire up AI orchestrator when API keys are available.
  // Register BOTH providers when keys exist; AI_PROVIDER determines which is primary (tried first).
  // This ensures Claude model PromptSpecs work even when AI_PROVIDER=openai, and vice versa.
  let orchestrator: AIOrchestrator | undefined;
  try {
    const providers = new ProviderRegistry();

    // Build both provider instances
    const anthropicProvider = env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY) : null;
    const openaiProvider = env.OPENAI_API_KEY ? new OpenAIProvider(env.OPENAI_API_KEY) : null;

    // Register primary first (determines fallback order)
    if (env.AI_PROVIDER === 'openai') {
      if (openaiProvider) providers.register(openaiProvider);
      if (anthropicProvider) providers.register(anthropicProvider);
    } else {
      // Default: anthropic primary
      if (anthropicProvider) providers.register(anthropicProvider);
      if (openaiProvider) providers.register(openaiProvider);
    }

    if (providers.all.length > 0) {
      const prompts = createDefaultPromptRegistry();
      const tracker = new TokenTracker(db);
      const budgetChecker = new BudgetChecker(tracker, {
        daily_tokens: env.AI_BUDGET_DAILY_TOKENS,
        monthly_tokens: env.AI_BUDGET_MONTHLY_TOKENS,
      });
      orchestrator = new AIOrchestrator(providers, prompts, tracker, budgetChecker);
    }
  } catch (err) {
    // Log AI init failure — endpoints return 503 when orchestrator is undefined
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[container] AI orchestrator disabled: ${msg}. Set valid API keys to enable AI features.`);
  }

  // T-005: AI task queue (in-memory for now; BullMQ/Redis upgrade path)
  const aiTaskQueue = new InMemoryAiTaskQueue(aiTaskRunRepo, orchestrator, telemetry);

  // T-012: Anomaly detection engine — subscribes to security-relevant events
  const anomalyEngine = new AnomalyEngine(eventBus, auditRepo, consoleLogger);
  anomalyEngine.start();

  // P04: Consumers (behind FF flags) — initialized as undefined, assigned later via container.*
  // P02-S7-T07: SessionService + OrchestratorService (behind FF flags)

  // Container object (needed by services that reference it)
  const container: Container = {
    env,
    db,
    eventBus,
    userRepo,
    goalRepo,
    strategyRepo,
    dailyTaskRepo,
    portfolioRepo,
    tacticRepo,
    executionRepo,
    marketRepo,
    notificationRepo,
    reportRepo,
    connectorRepo,
    settingsRepo,
    communityRepo,
    memoryRepo,
    conversationRepo,
    // Data Architecture v0.2
    ohlcvRepo,
    financialsRepo,
    companyProfileRepo,
    analystRatingRepo,
    earningsCalendarRepo,
    economicIndicatorRepo,
    eventRepo,
    portfolioSnapshotRepo,
    promptRepo,
    featureFlagRepo,
    auditRepo,
    aiTaskRunRepo,
    evalRepo,
    semanticContextRepo,
    orchestrator,
    aiTaskQueue,
    broker,
    marketAdapters,
    marketCache,
    marketDataGateway,
    aiRateLimiter,
    revocationStore,
    sessionStore,
    tokenBudget,
    streamBus,
    telemetry,
    anomalyEngine,
    alertConsumer: undefined,
    userProfileConsumer: undefined,
    sessionService: undefined,
    orchestratorService: undefined,
  };

  // MetricEngine — server-side metric computation (FF_REAL_METRICS)
  if (env.FF_REAL_METRICS) {
    container.metricEngine = new MetricEngine(container);
  }

  // Lazily instantiate services when FF flags are enabled
  if (env.FF_SESSION_SERVICE_ENABLED) {
    const { SessionService } = await import('./services/session/session-service.js');
    container.sessionService = new SessionService({
      container,
      streamBus: env.FF_STREAM_EVENTS_ENABLED ? streamBus : undefined,
    });

    const { OrchestratorService } = await import('./services/orchestrator/orchestrator-service.js');
    container.orchestratorService = new OrchestratorService(container);
  }

  // P04: Alert consumer — subscribes to Flink alert topics
  if (env.FF_FLINK_ALERTS_ENABLED && env.KAFKA_BROKERS) {
    const { AlertConsumer } = await import('./consumers/alert-consumer.js');
    container.alertConsumer = new AlertConsumer(streamBus, notificationRepo, consoleLogger);
  }

  // P04: User profile consumer — Kafka→Redis bridge
  if (env.FF_USER_PROFILE_ENRICHMENT && env.KAFKA_BROKERS && env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { UserProfileConsumer } = await import('./consumers/user-profile-consumer.js');
      const profileRedis = new IORedis(env.REDIS_URL);
      container.userProfileConsumer = new UserProfileConsumer(
        streamBus,
        profileRedis as any,
        consoleLogger,
      );
    } catch {
      console.warn('[container] User profile consumer unavailable — Redis connection failed');
    }
  }

  // FEAT-15: Card Pipeline V2 (FF_CARD_PIPELINE_V2)
  if (env.FF_CARD_PIPELINE_V2) {
    const { ResolverRegistry } = await import('./modules/chat/resolvers/index.js');
    const { CardOrchestrator } = await import('./modules/chat/pipeline/card-orchestrator.js');
    const { InMemoryFormStore } = await import('./modules/chat/form-cage.js');
    const { DefaultMarketDataLayer } = await import('./modules/chat/market-data-resolver.js');

    // FormStore (InMemory for dev; DBFormStore for production in future)
    container.formStore = new InMemoryFormStore();

    // MarketDataLayer (wraps existing MarketDataResolver)
    container.marketDataLayer = new DefaultMarketDataLayer(container);

    // Resolver Registry + register all Phase 2 resolvers
    const resolverRegistry = new ResolverRegistry();

    const { UserDataResolver } = await import('./modules/chat/resolvers/user-data.resolver.js');
    const { LiveFormResolver } = await import('./modules/chat/resolvers/live-form.resolver.js');
    const { MarketDataCardResolver } = await import('./modules/chat/resolvers/market-data.resolver.js');
    const { ChartResolver } = await import('./modules/chat/resolvers/chart.resolver.js');
    const { AnalyticsResolver } = await import('./modules/chat/resolvers/analytics.resolver.js');
    const { AnalysisPipelineRegistry } = await import('./modules/chat/resolvers/analysis-pipelines/index.js');
    const { BacktestPipeline } = await import('./modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js');

    // Analysis pipeline registry + pipelines
    const pipelineRegistry = new AnalysisPipelineRegistry();
    pipelineRegistry.register(new BacktestPipeline());

    resolverRegistry.register(new UserDataResolver());
    resolverRegistry.register(new LiveFormResolver());
    resolverRegistry.register(new MarketDataCardResolver());
    resolverRegistry.register(new ChartResolver());
    resolverRegistry.register(new AnalyticsResolver(pipelineRegistry));

    container.resolverRegistry = resolverRegistry;
    container.cardOrchestrator = new CardOrchestrator(resolverRegistry);
  }

  // P02-S6-T02: Start EventStreamBridge when streaming events are enabled
  if (env.FF_STREAM_EVENTS_ENABLED) {
    const { EventStreamBridge } = await import('@intellinvest/domain/events');
    const bridge = new EventStreamBridge(eventBus, streamBus);
    bridge.start();
  }

  return container;
}
