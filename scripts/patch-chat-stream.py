"""Patch chat page to use simulated streaming instead of setTimeout fallback."""
import re

path = 'apps/web/src/pages/demov1.1-chat.astro'
with open(path, 'r', encoding='utf-8') as f:
    content = f.read()

# Find the block to replace
start_marker = '        if (streamFn) {'
end_marker = '        function demoFallback() {\n        // Remove typing and show professional AI response based on intent\n        setTimeout(() => {'

idx1 = content.find(start_marker)
idx2 = content.find(end_marker)

if idx1 < 0 or idx2 < 0:
    print(f"Markers not found: start={idx1}, end={idx2}")
    exit(1)

end_of_replace = idx2 + len(end_marker)

replacement = r"""        // --- Simulated streaming (demo) or real API streaming ---
        {
          const demoResponses: Record<string, string> = {
            portfolio: "Based on my analysis of your current portfolio, here\u2019s a comprehensive health assessment:\n\n\ud83d\udcca **Portfolio Score: 82/100 (Good)**\n\nYour portfolio is well-diversified across asset classes with a Sharpe ratio of 2.1, above the 1.5 institutional benchmark.\n\n\u26a0\ufe0f **Key Concern: Tech Concentration**\nYour top 3 holdings (AAPL, MSFT, NVDA) represent 37.5% of your portfolio, exceeding the 30% threshold.\n\n\u2705 **Strengths:**\n\u2022 Strong risk-adjusted returns (+12.4% YTD)\n\u2022 Good liquidity score (94%)\n\u2022 Diversified across 6 asset classes\n\n\ud83d\udca1 **Recommendation:**\nConsider trimming tech exposure by 5-7% and rotating into VWO or XLV for better diversification.",
            strategy: "I\u2019ve analyzed your Growth & Dividend Blend strategy:\n\n\ud83d\udcc8 **Strategy Performance: +12.4% YTD**\nOutperforming S&P 500 by 3.2%, driven by strong stock selection in Technology.\n\n\ud83c\udfaf **Asset Allocation:**\n\u2022 US Equities: 45% (target: 45%) \u2705\n\u2022 Fixed Income: 22% (target: 25%) \u26a0\ufe0f\n\u2022 International: 18% (target: 20%) \u26a0\ufe0f\n\u2022 Alternatives: 10% (target: 10%) \u2705\n\n\ud83d\udca1 **Optimization:**\n1. Increase BND allocation by 3%\n2. Add VXUS for international diversification\n3. Consider protective puts on QQQ",
            market: "Current market intelligence briefing:\n\n\ud83d\udcca **Sentiment: Moderately Bullish (Fear & Greed: 68)**\n\n\ud83d\udcc8 **Key Indices:**\n\u2022 S&P 500: +0.82% \u2014 Tech earnings driving momentum\n\u2022 NASDAQ: +1.24% \u2014 AI/cloud leading\n\u2022 VIX: 16.4 \u2014 Low volatility\n\n\ud83d\udd25 **Hot Themes:**\n1. AI infrastructure spending +23% YoY\n2. Sector rotation: Staples \u2192 Healthcare\n3. NVDA & AAPL earnings next week\n\n\u26a0\ufe0f **Risk Watch:**\nFed rate cut pushed to H2 2026. Rising 10Y yields could pressure growth multiples.",
            risk: "Portfolio risk evaluation:\n\n\ud83d\udee1\ufe0f **Overall Risk: Moderate**\n\n\ud83d\udcca **Metrics:**\n\u2022 VaR (95%): -$4,820 daily\n\u2022 Beta: 1.12\n\u2022 Volatility: 14.8% annualized\n\u2022 Max Drawdown: -8.5%\n\n\u26a0\ufe0f **Stress Tests:**\n\u2022 Market Crash (-20%): -$18,240\n\u2022 Rate Hike (+100bps): -$5,670\n\u2022 Tech Rotation (-15%): -$11,430\n\n\ud83d\udd34 **Primary Risk: Tech at 37.5%**\nHedge with QQQ puts (~$420/quarter) to cut tail risk by 3.1%.",
            default: "I\u2019d be happy to help. Based on your portfolio and market conditions:\n\nYour portfolio scores 82/100 with a Sharpe ratio of 2.1. The market is moderately bullish with low volatility.\n\n\ud83d\udccc **Key Takeaways:**\n\u2022 Risk-adjusted returns above benchmark\n\u2022 Tech momentum supports current allocation\n\u2022 Consider small equity-to-bond rotation\n\nWould you like me to dive deeper into strategy, risk analysis, or market outlook?",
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
        }

        // Legacy demoFallback (no longer primary path, kept for edge cases)
        function _demoFallback() {
        setTimeout(() => {"""

content = content[:idx1] + replacement + content[end_of_replace:]

# Also fix the closing: change "} // end demoFallback" to "} // end _demoFallback"
content = content.replace('} // end demoFallback', '} // end _demoFallback')

with open(path, 'w', encoding='utf-8') as f:
    f.write(content)

print("Done! Chat page patched with simulated streaming.")
