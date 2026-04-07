/**
 * Chat→Market Bridge Handler
 *
 * Handles market data commands detected in chat messages.
 * Sub-intents: quote, news, sectors, movers, analysis.
 * Flow: intent detection → sub-intent routing → repo/adapter call → card response
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';

/** Recognised market sub-intents. */
type MarketSubIntent = 'quote' | 'news' | 'sectors' | 'movers' | 'analysis';

const SYMBOL_RE = /^[A-Z0-9.]{1,10}$/;

/**
 * Extract the sub-intent and symbol from the AI chatOutput.
 * The intent classifier places structured data under `chatOutput.intent` and
 * may also surface `chatOutput.parameters` or `chatOutput.setup_result`.
 */
function extractMarketParams(chatOutput: Record<string, unknown>): {
  subIntent: MarketSubIntent;
  symbol: string | null;
} {
  const intent = chatOutput.intent as Record<string, unknown> | undefined;
  const params =
    (chatOutput.setup_result as Record<string, unknown> | undefined) ??
    (chatOutput.parameters as Record<string, unknown> | undefined) ??
    {};

  // Sub-intent: try target_command first, then intent_subtype, then fall back to 'analysis'
  const rawSub =
    (intent?.target_command as string | undefined) ??
    (params.intent_subtype as string | undefined) ??
    'analysis';
  const subIntent = (['quote', 'news', 'sectors', 'movers', 'analysis'] as const).includes(
    rawSub as MarketSubIntent,
  )
    ? (rawSub as MarketSubIntent)
    : 'analysis';

  // Symbol extraction
  let symbol =
    (params.symbol as string | undefined) ??
    (intent?.symbol as string | undefined) ??
    null;
  if (symbol) symbol = symbol.toUpperCase();
  if (symbol && !SYMBOL_RE.test(symbol)) symbol = null;

  return { subIntent, symbol };
}

/**
 * Main handler: Chat→Market bridge.
 *
 * Called from command-dispatcher when intent.target_module = "market".
 */
export async function handleMarketCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { marketRepo, marketAdapters, orchestrator } = container;
  const extracted = extractMarketParams(chatOutput);
  const subIntent = extracted.subIntent;
  let symbol = extracted.symbol;

  // Pattern B: EC ticker fallback — if AI missed symbol, use pre-detected ticker
  if (!symbol && enrichedContext && enrichedContext.tickers.length > 0) {
    const topTicker = enrichedContext.tickers[0]!;
    if (topTicker.confidence >= 0.85 && SYMBOL_RE.test(topTicker.ticker)) {
      symbol = topTicker.ticker;
    }
  }

  // Pattern B: EC sector expansion — for sector-level queries, expand to top tickers
  const sectorSymbols: string[] = [];
  if (!symbol && enrichedContext && enrichedContext.sectors.length > 0) {
    for (const sector of enrichedContext.sectors) {
      if (sector.top_tickers) sectorSymbols.push(...sector.top_tickers);
    }
  }

  try {
    switch (subIntent) {
      // ── Quote ───────────────────────────────────────────────
      case 'quote': {
        if (!symbol) {
          return ok(request, {
            response_text: 'Please specify a stock symbol (e.g. AAPL, MSFT).',
            card_data: null,
          });
        }

        // Try DB cache first, fall through to adapter
        let quote = await marketRepo.getQuote(symbol);
        if (!quote) {
          try {
            const fresh = await marketAdapters.fetchQuote(symbol);
            await marketRepo.upsertQuote({
              symbol: fresh.symbol,
              price: String(fresh.price),
              change: String(fresh.change),
              changePct: String(fresh.changePct),
              volume: fresh.volume,
              marketCap: fresh.marketCap != null ? String(fresh.marketCap) : undefined,
              peRatio: fresh.peRatio != null ? String(fresh.peRatio) : undefined,
              dayHigh: String(fresh.dayHigh),
              dayLow: String(fresh.dayLow),
              open: String(fresh.open),
              previousClose: String(fresh.previousClose),
            });
            quote = await marketRepo.getQuote(symbol);
          } catch {
            // Adapter unavailable — return what we have
          }
        }

        if (!quote) {
          return ok(request, {
            response_text: `Unable to retrieve quote data for ${symbol} at the moment.`,
            card_data: null,
          });
        }

        return ok(request, {
          response_text: `Here is the latest quote for ${symbol}.`,
          card_data: {
            card_type: 'stock_quote',
            symbol: quote.symbol,
            price: quote.price,
            change: quote.change,
            change_pct: quote.changePct,
            volume: quote.volume,
            market_cap: quote.marketCap ?? null,
            pe_ratio: quote.peRatio ?? null,
            day_high: quote.dayHigh,
            day_low: quote.dayLow,
            open: quote.open,
            previous_close: quote.previousClose,
            updated_at: quote.updatedAt,
          },
        });
      }

      // ── News ────────────────────────────────────────────────
      case 'news': {
        let articles = await marketRepo.findNews(10, 0, symbol ?? undefined);

        // If DB is sparse, try fetching fresh news
        if (articles.length < 3) {
          try {
            const fresh = await marketAdapters.fetchNews({
              symbols: symbol ? [symbol] : undefined,
              limit: 10,
            });
            if (fresh.length > 0) {
              await marketRepo.insertNews(
                fresh.map((n) => ({
                  title: n.title,
                  summary: n.summary,
                  sourceName: n.sourceName,
                  sourceUrl: n.sourceUrl,
                  publishedAt: n.publishedAt,
                  relevanceScore: String(n.relevanceScore ?? '0.5'),
                  symbols: n.symbols,
                  sentiment: (n.sentiment ?? 'neutral') as 'positive' | 'neutral' | 'negative',
                })),
              );
              articles = await marketRepo.findNews(10, 0, symbol ?? undefined);
            }
          } catch {
            // Adapter failure — return whatever we have
          }
        }

        const headline = symbol
          ? `Here are the latest news articles for ${symbol}.`
          : 'Here are the latest market news articles.';

        return ok(request, {
          response_text: headline,
          card_data: {
            card_type: 'market_news',
            symbol: symbol ?? null,
            articles: articles.map((a) => ({
              title: (a as Record<string, unknown>).title,
              summary: (a as Record<string, unknown>).summary,
              source_name: (a as Record<string, unknown>).sourceName,
              source_url: (a as Record<string, unknown>).sourceUrl,
              published_at: (a as Record<string, unknown>).publishedAt,
              sentiment: (a as Record<string, unknown>).sentiment ?? 'neutral',
            })),
          },
        });
      }

      // ── Sectors ─────────────────────────────────────────────
      case 'sectors': {
        let sectors = await marketRepo.getLatestSectorPerformance();

        if (sectors.length === 0) {
          try {
            const today = new Date().toISOString().split('T')[0]!;
            const fresh = await marketAdapters.fetchSectorPerformance();
            await marketRepo.insertSectorPerformance(
              fresh.map((s) => ({
                sector: s.sector,
                changePct: String(s.changePct),
                snapshotDate: today,
              })),
            );
            sectors = await marketRepo.getLatestSectorPerformance();
          } catch {
            // Adapter failure
          }
        }

        return ok(request, {
          response_text: 'Here is the current sector performance breakdown.',
          card_data: {
            card_type: 'sector_heatmap',
            sectors: sectors.map((s) => ({
              sector: (s as Record<string, unknown>).sector,
              change_pct: (s as Record<string, unknown>).changePct,
              snapshot_date: (s as Record<string, unknown>).snapshotDate,
            })),
          },
        });
      }

      // ── Movers ──────────────────────────────────────────────
      case 'movers': {
        let movers = await marketRepo.getLatestMovers();

        if (movers.length === 0) {
          try {
            const today = new Date().toISOString().split('T')[0]!;
            const fresh = await marketAdapters.fetchMarketMovers();
            const moversToInsert = [
              ...fresh.gainers.map((m) => ({
                symbol: m.symbol,
                name: m.name,
                price: String(m.price),
                changePct: String(m.changePct),
                volume: m.volume,
                moverType: 'gainer' as const,
                snapshotDate: today,
              })),
              ...fresh.losers.map((m) => ({
                symbol: m.symbol,
                name: m.name,
                price: String(m.price),
                changePct: String(m.changePct),
                volume: m.volume,
                moverType: 'loser' as const,
                snapshotDate: today,
              })),
            ];
            await marketRepo.insertMovers(moversToInsert);
            movers = await marketRepo.getLatestMovers();
          } catch {
            // Adapter failure
          }
        }

        const gainers = movers.filter(
          (m) => (m as Record<string, unknown>).moverType === 'gainer',
        );
        const losers = movers.filter(
          (m) => (m as Record<string, unknown>).moverType === 'loser',
        );

        return ok(request, {
          response_text: "Here are today's top market movers.",
          card_data: {
            card_type: 'market_movers',
            gainers: gainers.map((m) => ({
              symbol: (m as Record<string, unknown>).symbol,
              name: (m as Record<string, unknown>).name,
              price: (m as Record<string, unknown>).price,
              change_pct: (m as Record<string, unknown>).changePct,
              volume: (m as Record<string, unknown>).volume,
            })),
            losers: losers.map((m) => ({
              symbol: (m as Record<string, unknown>).symbol,
              name: (m as Record<string, unknown>).name,
              price: (m as Record<string, unknown>).price,
              change_pct: (m as Record<string, unknown>).changePct,
              volume: (m as Record<string, unknown>).volume,
            })),
          },
        });
      }

      // ── Analysis (AI-powered) ───────────────────────────────
      case 'analysis': {
        if (!orchestrator) {
          reply.status(503);
          return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
        }

        // Gather context for the AI analysis
        const contextParts: string[] = [];

        if (symbol) {
          const quote = await marketRepo.getQuote(symbol);
          if (quote) {
            contextParts.push(
              `Quote for ${symbol}: price=${quote.price}, change=${quote.change} (${quote.changePct}%), volume=${quote.volume}`,
            );
          }
        }

        const sentiment = await marketRepo.getLatestSentiment();
        if (sentiment) {
          contextParts.push(
            `Market sentiment: overall=${(sentiment as Record<string, unknown>).overallSentiment}, fear_greed=${(sentiment as Record<string, unknown>).fearGreedIndex}`,
          );
        }

        // Pattern A: Enrich analysis with semantic context
        if (enrichedContext) {
          if (enrichedContext.sectors.length > 0) {
            contextParts.push(`User's sector interest: ${enrichedContext.sectors.map(s => `${s.name_en}(${s.name_zh})`).join(', ')}`);
          }
          if (enrichedContext.style_hints.length > 0) {
            contextParts.push(`Investment style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}`);
          }
          if (enrichedContext.risk_preference) {
            contextParts.push(`Risk preference: ${enrichedContext.risk_preference}`);
          }
          if (sectorSymbols.length > 0 && !symbol) {
            contextParts.push(`Sector top tickers: ${sectorSymbols.slice(0, 6).join(', ')}`);
          }
        }

        const result = await orchestrator.execute({
          use_case: 'market.analysis',
          input: {
            user_message: userMessage,
            symbol: symbol ?? undefined,
            market_context: contextParts.join('\n'),
          },
          user_id: request.user.sub,
          trace_id: request.traceId,
          options: { max_tokens: 600 },
        });

        const analysisText =
          typeof result.output === 'string'
            ? result.output
            : (result.output as Record<string, unknown> | null)?.analysis as string ??
              'Unable to generate analysis at this time.';

        return ok(request, {
          response_text: analysisText,
          card_data: {
            card_type: 'market_analysis',
            symbol: symbol ?? null,
            analysis: analysisText,
          },
        });
      }

      default: {
        return null;
      }
    }
  } catch (err) {
    request.log.error({ err, subIntent, symbol }, 'market-handler: unexpected error');
    return { __command_failed: true };
  }
}
