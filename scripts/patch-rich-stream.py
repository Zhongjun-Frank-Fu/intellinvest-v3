"""Patch chat page: merge streaming text + rich HTML card rendering."""

path = 'apps/web/src/pages/demov1.1-chat.astro'
with open(path, 'r', encoding='utf-8') as f:
    content = f.read()

# ─── PATCH 1: Insert detectIntent() + demoIntros after _chatTemplates declaration ───
insert_after = "    let _chatTemplates: Record<string, string> | null = null;\n"
detect_intent_code = r"""
    /** Detect user intent from message keywords. Returns a template key or null. */
    function detectIntent(msg: string): string | null {
      const m = msg.toLowerCase();
      // Chart types (highest priority — specific keywords)
      if (m.includes('candlestick') || m.includes('k\u7ebf') || m.includes('\u8721\u70db')) return 'chart-candlestick';
      if (m.includes('ohlc') || m.includes('\u67f1\u72b6\u56fe') || m.includes('open high low')) return 'chart-ohlc';
      if (m.includes('renko') || m.includes('\u7816\u578b') || m.includes('brick')) return 'chart-renko';
      if (m.includes('heikin') || m.includes('\u5e73\u5747k') || m.includes('\u5e73\u5747\u7ebf')) return 'chart-heikin-ashi';
      if (m.includes('footprint') || m.includes('\u8db3\u8ff9') || m.includes('order flow') || m.includes('\u6210\u4ea4')) return 'chart-footprint';
      if (m.includes('kagi') || m.includes('\u5361\u5409') || m.includes('\u9634\u9633\u7ebf')) return 'chart-kagi';
      // Risk / VaR
      if (m.includes('risk') || m.includes('var') || m.includes('stress') || m.includes('drawdown')) return 'risk-analysis';
      // Rebalance
      if (m.includes('rebalance') || m.includes('drift') || m.includes('allocation') && m.includes('adjust')) return 'rebalance';
      // Strategy generate vs refine
      if (m.includes('strategy') && (m.includes('generate') || m.includes('create') || m.includes('new'))) return 'generate-strategy';
      if (m.includes('strategy') && (m.includes('refine') || m.includes('improve') || m.includes('optimize'))) return 'strategy-refine';
      // Earnings
      if (m.includes('earnings') || m.includes('eps') || m.includes('revenue') || m.includes('quarterly')) return 'earnings-analysis';
      // Stock / Technical
      if ((m.includes('stock') || m.includes('chart') || m.includes('technical') || m.includes('support') || m.includes('resistance') || m.includes('analyz')) && !m.includes('news')) return 'analyze-stock';
      // Momentum
      if (m.includes('momentum') || m.includes('scanner') || m.includes('rsi') || m.includes('macd') || m.includes('signal') || m.includes('oversold') || m.includes('overbought')) return 'momentum-scan';
      // Sector
      if (m.includes('sector') || m.includes('heatmap') || m.includes('rotation') || m.includes('flow')) return 'sector-analysis';
      // News
      if (m.includes('news') || m.includes('headline') || m.includes('impact')) return 'analyze-news';
      // Report
      if (m.includes('report') || m.includes('performance') || m.includes('attribution')) return 'generate-report';
      // Compliance
      if (m.includes('compliance') || m.includes('audit') || m.includes('regulation')) return 'compliance-check';
      // Tasks
      if (m.includes('task') || m.includes('todo') || m.includes('plan')) return 'generate-tasks';
      // Market
      if (m.includes('market') || m.includes('sentiment') || m.includes('vix')) return 'market-analysis';
      // Portfolio
      if (m.includes('portfolio') || m.includes('health') || m.includes('holding') || m.includes('diversif')) return 'portfolio-review';
      return null;
    }

    /** Short text intros for each template (streamed before the card). */
    const demoIntros: Record<string, string> = {
      'generate-strategy': "I've analyzed your risk profile and current market conditions to generate a new investment strategy. Here's the Balanced Growth Strategy optimized for risk-adjusted returns:",
      'portfolio-review': "I've completed a comprehensive health assessment of your portfolio. Let me walk you through the key findings across diversification, risk-adjusted returns, and concentration metrics:",
      'rebalance': "I've detected portfolio drift from your target allocation. Here's an optimal rebalancing plan with minimized tax impact:",
      'risk-analysis': "I've run a full risk evaluation across multiple dimensions including VaR, stress tests, and concentration analysis. Here are the findings:",
      'market-analysis': "Here's your real-time market intelligence briefing with key indices, sector flows, and sentiment indicators:",
      'generate-report': "I've compiled your performance report with attribution analysis. Here's a summary of your portfolio's returns and key drivers:",
      'compliance-check': "I've completed a full regulatory and internal policy compliance scan. All positions and pending orders have been reviewed:",
      'generate-tasks': "Based on your active strategies and current market conditions, I've generated your task list for the upcoming period:",
      'strategy-refine': "I've analyzed your current strategy against the latest market regime. Here are three optimization opportunities I've identified:",
      'chart-candlestick': "I've pulled the candlestick chart analysis for AAPL. Here's the technical breakdown with key patterns and volume analysis:",
      'chart-ohlc': "Here's the OHLC bar chart analysis with price action patterns and volume confirmation:",
      'chart-renko': "I've generated a Renko chart analysis to filter out noise and highlight the true trend structure:",
      'chart-heikin-ashi': "Here's the Heikin-Ashi chart analysis with smoothed candles for clearer trend identification:",
      'chart-footprint': "I've compiled the footprint chart showing order flow and volume distribution at each price level:",
      'chart-kagi': "Here's the Kagi chart analysis focusing on price reversals and trend changes without time-based noise:",
      'analyze-stock': "I've completed a deep dive analysis on AAPL including technical indicators, key levels, and price action:",
      'momentum-scan': "I've scanned the market for top momentum signals across equities. Here are the strongest setups:",
      'sector-analysis': "Here's the sector performance heatmap with institutional flow data showing where smart money is rotating:",
      'analyze-news': "I've analyzed recent news headlines and their impact on your portfolio. Here's the sentiment breakdown:",
      'earnings-analysis': "I've compiled the earnings analysis with revenue trends, EPS surprises, and forward estimates:",
      'default': "I'd be happy to help. Based on your portfolio and current market conditions, your portfolio scores 82/100 with a Sharpe ratio of 2.1. The market is moderately bullish with low volatility.\n\nWould you like me to dive deeper into strategy optimization, risk analysis, or market outlook?",
    };

"""

if insert_after in content:
    content = content.replace(insert_after, insert_after + detect_intent_code)
    print("PATCH 1: Inserted detectIntent() + demoIntros")
else:
    print("ERROR: Could not find insert point for PATCH 1")
    exit(1)

# ─── PATCH 2: Replace the streaming block to use detectIntent + render cards ───
old_streaming = """        // --- Simulated streaming (demo) or real API streaming ---
        {
          const demoResponses: Record<string, string> = {
            portfolio: "Based on my analysis of your current portfolio, here\u2019s a comprehensive health assessment:\\n\\n\ud83d\udcca **Portfolio Score: 82/100 (Good)**\\n\\nYour portfolio is well-diversified across asset classes with a Sharpe ratio of 2.1, above the 1.5 institutional benchmark.\\n\\n\u26a0\ufe0f **Key Concern: Tech Concentration**\\nYour top 3 holdings (AAPL, MSFT, NVDA) represent 37.5% of your portfolio, exceeding the 30% threshold.\\n\\n\u2705 **Strengths:**\\n\u2022 Strong risk-adjusted returns (+12.4% YTD)\\n\u2022 Good liquidity score (94%)\\n\u2022 Diversified across 6 asset classes\\n\\n\ud83d\udca1 **Recommendation:**\\nConsider trimming tech exposure by 5-7% and rotating into VWO or XLV for better diversification.",
            strategy: "I\u2019ve analyzed your Growth & Dividend Blend strategy:\\n\\n\ud83d\udcc8 **Strategy Performance: +12.4% YTD**\\nOutperforming S&P 500 by 3.2%, driven by strong stock selection in Technology.\\n\\n\ud83c\udfaf **Asset Allocation:**\\n\u2022 US Equities: 45% (target: 45%) \u2705\\n\u2022 Fixed Income: 22% (target: 25%) \u26a0\ufe0f\\n\u2022 International: 18% (target: 20%) \u26a0\ufe0f\\n\u2022 Alternatives: 10% (target: 10%) \u2705\\n\\n\ud83d\udca1 **Optimization:**\\n1. Increase BND allocation by 3%\\n2. Add VXUS for international diversification\\n3. Consider protective puts on QQQ",
            market: "Current market intelligence briefing:\\n\\n\ud83d\udcca **Sentiment: Moderately Bullish (Fear & Greed: 68)**\\n\\n\ud83d\udcc8 **Key Indices:**\\n\u2022 S&P 500: +0.82% \u2014 Tech earnings driving momentum\\n\u2022 NASDAQ: +1.24% \u2014 AI/cloud leading\\n\u2022 VIX: 16.4 \u2014 Low volatility\\n\\n\ud83d\udd25 **Hot Themes:**\\n1. AI infrastructure spending +23% YoY\\n2. Sector rotation: Staples \u2192 Healthcare\\n3. NVDA & AAPL earnings next week\\n\\n\u26a0\ufe0f **Risk Watch:**\\nFed rate cut pushed to H2 2026. Rising 10Y yields could pressure growth multiples.",
            risk: "Portfolio risk evaluation:\\n\\n\ud83d\udee1\ufe0f **Overall Risk: Moderate**\\n\\n\ud83d\udcca **Metrics:**\\n\u2022 VaR (95%): -$4,820 daily\\n\u2022 Beta: 1.12\\n\u2022 Volatility: 14.8% annualized\\n\u2022 Max Drawdown: -8.5%\\n\\n\u26a0\ufe0f **Stress Tests:**\\n\u2022 Market Crash (-20%): -$18,240\\n\u2022 Rate Hike (+100bps): -$5,670\\n\u2022 Tech Rotation (-15%): -$11,430\\n\\n\ud83d\udd34 **Primary Risk: Tech at 37.5%**\\nHedge with QQQ puts (~$420/quarter) to cut tail risk by 3.1%.",
            default: "I\u2019d be happy to help. Based on your portfolio and market conditions:\\n\\nYour portfolio scores 82/100 with a Sharpe ratio of 2.1. The market is moderately bullish with low volatility.\\n\\n\ud83d\udccc **Key Takeaways:**\\n\u2022 Risk-adjusted returns above benchmark\\n\u2022 Tech momentum supports current allocation\\n\u2022 Consider small equity-to-bond rotation\\n\\nWould you like me to dive deeper into strategy, risk analysis, or market outlook?",
          };

          const msg = msgText.toLowerCase();
          let responseText = demoResponses.default;
          if (msg.includes('portfolio') || msg.includes('health') || msg.includes('holding')) responseText = demoResponses.portfolio;
          else if (msg.includes('strategy') || msg.includes('allocation') || msg.includes('perform')) responseText = demoResponses.strategy;
          else if (msg.includes('market') || msg.includes('sentiment') || msg.includes('news')) responseText = demoResponses.market;
          else if (msg.includes('risk') || msg.includes('drawdown') || msg.includes('var')) responseText = demoResponses.risk;

          const effectiveStreamFn = streamFn || ((_message: string, cbs: { onChunk: (t: string) => void; onDone: () => void; onError: (e: any) => void }) => {
            const words = responseText.split(' ');
            let i = 0;
            const interval = setInterval(() => {
              if (i < words.length) {
                cbs.onChunk((i === 0 ? '' : ' ') + words[i]);
                i++;
              } else {
                clearInterval(interval);
                cbs.onDone();
              }
            }, 30);
          });

          const streamMsg = document.createElement('div');
          streamMsg.className = 'flex items-start gap-4 max-w-4xl mx-auto msg-enter';
          const streamBubble = document.createElement('div');
          streamBubble.className = 'bg-[var(--color-surface)] p-5 rounded-xl rounded-tl-none border border-[var(--color-border)] shadow-sm max-w-2xl';
          const streamText = document.createElement('p');
          streamText.className = 'text-[var(--color-text)] text-sm leading-relaxed whitespace-pre-wrap';
          streamBubble.appendChild(streamText);
          streamMsg.innerHTML = `<div class="w-10 h-10 rounded-full bg-[var(--color-primary)] flex items-center justify-center shrink-0 text-white shadow-lg shadow-[var(--color-primary)]/20"><span class="material-symbols-outlined">auto_awesome</span></div>`;
          streamMsg.appendChild(streamBubble);

          let fullText = '';
          setTimeout(() => {
            effectiveStreamFn(msgText, {
              onChunk: (text: string) => {
                if (!fullText) typing.replaceWith(streamMsg);
                fullText += text;
                streamText.textContent = fullText;
                const sc = messagesArea.closest('.overflow-y-auto') ?? messagesArea;
                sc.scrollTop = sc.scrollHeight;
              },
              onDone: () => {
                if (!fullText) { typing.replaceWith(streamMsg); streamText.textContent = '(Empty response)'; }
                const ts2 = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
                const timeEl = document.createElement('span');
                timeEl.className = 'text-[10px] text-[var(--color-text-muted)] mt-2 block';
                timeEl.textContent = `${ts2} \u00b7 AI Agent v4.2 \u00b7 Claude Sonnet 4.6`;
                streamBubble.appendChild(timeEl);
              },
              onError: () => {
                if (!fullText) { typing.replaceWith(streamMsg); streamText.textContent = 'Sorry, an error occurred. Please try again.'; }
              },
            });
          }, 800);
        }"""

new_streaming = """        // --- Rich streaming: text intro + card rendering ---
        {
          const templateKey = detectIntent(msgText);
          const responseText = demoIntros[templateKey ?? 'default'];

          const effectiveStreamFn = streamFn || ((_message: string, cbs: { onChunk: (t: string) => void; onDone: () => void; onError: (e: any) => void }) => {
            const words = responseText.split(' ');
            let i = 0;
            const interval = setInterval(() => {
              if (i < words.length) {
                cbs.onChunk((i === 0 ? '' : ' ') + words[i]);
                i++;
              } else {
                clearInterval(interval);
                cbs.onDone();
              }
            }, 30);
          });

          // DOM: avatar + wrapper(space-y-4) > textBubble + [card]
          const streamMsg = document.createElement('div');
          streamMsg.className = 'flex items-start gap-4 max-w-4xl mx-auto msg-enter';
          const wrapper = document.createElement('div');
          wrapper.className = 'flex-1 space-y-4';
          const streamBubble = document.createElement('div');
          streamBubble.className = 'bg-[var(--color-surface)] p-5 rounded-xl rounded-tl-none border border-[var(--color-border)] shadow-sm max-w-2xl';
          const streamText = document.createElement('p');
          streamText.className = 'text-[var(--color-text)] text-sm leading-relaxed whitespace-pre-wrap';
          streamBubble.appendChild(streamText);
          wrapper.appendChild(streamBubble);
          streamMsg.innerHTML = `<div class="w-10 h-10 rounded-full bg-[var(--color-primary)] flex items-center justify-center shrink-0 text-white shadow-lg shadow-[var(--color-primary)]/20"><span class="material-symbols-outlined">auto_awesome</span></div>`;
          streamMsg.appendChild(wrapper);

          let fullText = '';
          let intentFromApi: string | null = null; // For real API: stored from onIntent event
          setTimeout(() => {
            effectiveStreamFn(msgText, {
              onChunk: (text: string) => {
                if (!fullText) typing.replaceWith(streamMsg);
                fullText += text;
                streamText.textContent = fullText;
                const sc = messagesArea.closest('.overflow-y-auto') ?? messagesArea;
                sc.scrollTop = sc.scrollHeight;
              },
              onDone: () => {
                if (!fullText) { typing.replaceWith(streamMsg); streamText.textContent = '(Empty response)'; }
                const ts2 = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
                const timeEl = document.createElement('span');
                timeEl.className = 'text-[10px] text-[var(--color-text-muted)] mt-2 block';
                timeEl.textContent = `${ts2} \\u00b7 AI Agent v4.2 \\u00b7 Claude Sonnet 4.6`;
                streamBubble.appendChild(timeEl);

                // Render rich HTML card if intent was detected
                const cardKey = intentFromApi ?? templateKey;
                if (cardKey) {
                  const cardTs = ts2;
                  const templates: Record<string, string> = _chatTemplates ??= ((() => { const el = document.querySelector('[data-chat-templates]'); return el ? JSON.parse(el.textContent || '{}') : {}; })());
                  // Lazy-init templates from _demoFallback if not yet loaded
                  if (!_chatTemplates || Object.keys(_chatTemplates).length === 0) {
                    // Trigger lazy init by accessing the legacy fallback's template object
                    try { _demoFallbackInit(cardTs); } catch {}
                  }
                  const cardHTML = _chatTemplates?.[cardKey];
                  if (cardHTML) {
                    const cardContainer = document.createElement('div');
                    cardContainer.className = 'fade-up';
                    cardContainer.innerHTML = cardHTML;
                    wrapper.appendChild(cardContainer);
                    const sc2 = messagesArea.closest('.overflow-y-auto') ?? messagesArea;
                    sc2.scrollTop = sc2.scrollHeight;
                  }
                }
              },
              onError: () => {
                if (!fullText) { typing.replaceWith(streamMsg); streamText.textContent = 'Sorry, an error occurred. Please try again.'; }
              },
              // Real API can send intent event
              onIntent: (data: { template_key: string }) => { intentFromApi = data.template_key; },
            } as any);
          }, 800);
        }"""

if old_streaming in content:
    content = content.replace(old_streaming, new_streaming)
    print("PATCH 2: Replaced streaming block with rich streaming")
else:
    print("ERROR: Could not find streaming block for PATCH 2")
    # Try to find a partial match
    marker = "// --- Simulated streaming (demo) or real API streaming ---"
    if marker in content:
        print(f"  Found marker at position {content.find(marker)}")
    else:
        print("  Marker not found either")
    exit(1)

# ─── PATCH 3: Rename _demoFallback to _demoFallbackInit to be callable for template init ───
content = content.replace(
    "        // Legacy demoFallback (no longer primary path, kept for edge cases)\n        function _demoFallback() {",
    "        // Template initializer — called once to lazy-init _chatTemplates\n        function _demoFallbackInit(ts: string) {"
)
print("PATCH 3: Renamed _demoFallback to _demoFallbackInit")

with open(path, 'w', encoding='utf-8') as f:
    f.write(content)

print("All patches applied successfully!")
