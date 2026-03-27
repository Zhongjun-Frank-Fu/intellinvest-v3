// Providers
export type { AIProvider, AIMessage, AIProviderOptions, AIResponse, AIStreamChunk } from './providers/types.js';
export { AnthropicProvider } from './providers/anthropic.js';
export { OpenAIProvider } from './providers/openai.js';
export { ProviderRegistry } from './providers/registry.js';

// Prompts
export type { PromptSpec, ProviderOverride } from './prompts/types.js';
export { renderTemplate } from './prompts/types.js';
export { PromptRegistry } from './prompts/registry.js';
export { DbPromptRegistry, type PromptStore } from './prompts/db-registry.js';
export { createDefaultPromptRegistry } from './prompts/defaults.js';

// Budget
export { TokenTracker, type TokenUsageRecord } from './budget/tracker.js';
export { BudgetChecker, type BudgetLimits, type BudgetCheckResult } from './budget/checker.js';
export { estimateTokens, estimateChainCost } from './budget/estimator.js';

// Orchestrator
export { AIOrchestrator, BudgetExceededError, OrchestratorError, OutputValidationError } from './orchestrator.js';
export type { ExecuteParams, ExecuteResult } from './orchestrator.js';

// Utilities
export { extractSymbols } from './utils/symbol-extractor.js';

// v0.13: Vercel AI SDK Adapter
export { initVercelProviders, vercelStreamText, vercelGenerateText } from './providers/vercel-adapter.js';

// v0.13: Sliding Window + History Compression
export { compressHistory, needsCompression, type ConversationMessage, type CompressionConfig } from './context/sliding-window.js';
