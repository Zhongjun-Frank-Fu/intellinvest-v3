import { escapeHtml, formatPct, formatUsd } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;
const pct = formatPct;
const usd = formatUsd;
const clr = (n: number) => n >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

export const marketRenderers: Record<string, (cd: CardData) => string> = {
  market_analysis: (cd) => {
    const d = cd.data;
    const drivers = (d.key_drivers ?? []) as string[];
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        ${`<h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">monitoring</span> ${esc(cd.title)}</h4>`}
        <div class="grid grid-cols-3 gap-3 mb-4">${[
          { label: 'Trend', value: d.trend_bias, color: d.trend_bias === 'bullish' ? 'var(--color-accent)' : d.trend_bias === 'bearish' ? 'var(--color-danger)' : 'var(--color-text-muted)' },
          { label: 'Volatility', value: d.volatility_regime, color: 'var(--color-heading)' },
          { label: 'Sentiment', value: d.sentiment_regime, color: 'var(--color-heading)' },
        ].map(m => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
          <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">${m.label}</p>
          <p class="text-sm font-bold capitalize mt-1" style="color:${m.color}">${esc(m.value)}</p></div>`).join('')}</div>
        ${d.fear_greed_index != null ? `<div class="mb-4"><div class="flex items-center justify-between mb-1">
          <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Fear & Greed Index</p>
          <p class="text-xs font-bold text-[var(--color-heading)]">${d.fear_greed_index}</p></div>
          <div class="h-2.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
            <div class="h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)]" style="width:${d.fear_greed_index}%"></div></div>
          <div class="flex justify-between text-[9px] text-[var(--color-text-faint)] mt-0.5"><span>Extreme Fear</span><span>Extreme Greed</span></div></div>` : ''}
        ${drivers.length ? `<div class="mb-3"><p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Key Drivers</p>
          <ul class="space-y-1">${drivers.map(dr => `<li class="text-xs text-[var(--color-text-muted)] flex items-start gap-2"><span class="text-[var(--color-primary)] mt-0.5">\u2022</span>${esc(dr)}</li>`).join('')}</ul></div>` : ''}
        ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)] leading-relaxed">${esc(d.summary)}</p>` : ''}</div>`;
  },

  risk_analysis: (cd) => {
    const d = cd.data;
    const scenarios = (d.stress_scenarios ?? []) as any[];
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">shield</span> ${esc(cd.title)}</h4>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">${[
          d.var_95 != null && { label: 'VaR (95%)', value: d.var_95.toFixed(1) + '%', color: 'var(--color-danger)' },
          d.cvar_95 != null && { label: 'CVaR (95%)', value: d.cvar_95.toFixed(1) + '%', color: 'var(--color-danger)' },
          d.beta != null && { label: 'Beta', value: d.beta.toFixed(2), color: 'var(--color-heading)' },
          d.volatility != null && { label: 'Volatility', value: d.volatility.toFixed(1) + '%', color: 'var(--color-heading)' },
        ].filter(Boolean).map((m: any) => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
          <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">${m.label}</p>
          <p class="text-sm font-bold mt-1" style="color:${m.color}">${m.value}</p></div>`).join('')}</div>
        ${d.risk_score != null ? `<div class="mb-4"><div class="flex justify-between mb-1"><p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Risk Score</p><p class="text-xs font-bold text-[var(--color-heading)]">${d.risk_score}/100</p></div>
          <div class="h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${d.risk_score}%;background:${d.risk_score < 33 ? 'var(--color-accent)' : d.risk_score < 66 ? 'var(--color-warning)' : 'var(--color-danger)'}"></div></div></div>` : ''}
        ${scenarios.length ? `<p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Stress Scenarios</p>
          <div class="space-y-2">${scenarios.map(s => `<div class="flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]">
            <div><p class="text-xs text-[var(--color-heading)] font-medium">${esc(s.scenario)}</p>${s.probability ? `<p class="text-[10px] text-[var(--color-text-faint)]">P: ${esc(s.probability)}</p>` : ''}</div>
            <span class="text-sm font-bold text-[var(--color-danger)]">${s.impact_pct.toFixed(1)}%</span></div>`).join('')}</div>` : ''}</div>`;
  },

  sector_analysis: (cd) => {
    const d = cd.data;
    const sectors = (d.sectors ?? []) as any[];
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">grid_view</span> ${esc(cd.title)}</h4>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${sectors.map(s => {
          const intensity = Math.min(Math.abs(s.change_pct) * 30, 100);
          const bg = s.change_pct >= 0 ? `rgba(16,185,129,${intensity/100*0.3})` : `rgba(239,68,68,${intensity/100*0.3})`;
          return `<div class="rounded-lg p-3 border border-[var(--color-border)] text-center" style="background:${bg}">
            <p class="text-[10px] font-bold text-[var(--color-text-muted)] uppercase">${esc(s.name)}</p>
            ${s.ticker ? `<p class="text-[9px] text-[var(--color-text-faint)]">${esc(s.ticker)}</p>` : ''}
            <p class="text-sm font-bold mt-1" style="color:${clr(s.change_pct)}">${pct(s.change_pct)}</p>
            ${s.volume ? `<p class="text-[9px] text-[var(--color-text-faint)] mt-0.5">Vol: ${esc(s.volume)}</p>` : ''}</div>`;
        }).join('')}</div></div>`;
  },

  stock_analysis: (cd) => {
    const d = cd.data;
    const indicators = (d.indicators ?? []) as any[];
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        <div class="flex items-center justify-between mb-4">
          <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2"><span class="material-symbols-outlined text-sm">candlestick_chart</span> ${esc(cd.title)}</h4>
          ${d.ticker ? `<div class="text-right"><p class="text-xs text-[var(--color-text-faint)] uppercase font-bold">${esc(d.ticker)}</p>
            <p class="text-lg font-bold text-[var(--color-heading)]">${usd(d.price ?? 0)}</p>
            ${d.change_pct != null ? `<p class="text-xs font-medium" style="color:${clr(d.change_pct)}">${pct(d.change_pct)}</p>` : ''}</div>` : ''}</div>
        ${(d.support != null || d.resistance != null) ? `<div class="flex gap-3 mb-4">${d.support != null ? `<div class="flex-1 rounded-lg p-2.5 text-center border border-[var(--color-accent)]/20" style="background:rgba(16,185,129,0.1)"><p class="text-[10px] text-[var(--color-accent)] uppercase font-bold">Support</p><p class="text-sm font-bold text-[var(--color-accent)]">${usd(d.support)}</p></div>` : ''}${d.resistance != null ? `<div class="flex-1 rounded-lg p-2.5 text-center border border-[var(--color-danger)]/20" style="background:rgba(239,68,68,0.1)"><p class="text-[10px] text-[var(--color-danger)] uppercase font-bold">Resistance</p><p class="text-sm font-bold text-[var(--color-danger)]">${usd(d.resistance)}</p></div>` : ''}</div>` : ''}
        ${indicators.length ? `<div class="space-y-2"><p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Technical Indicators</p>
          ${indicators.map(ind => `<div class="flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]">
            <p class="text-xs font-medium text-[var(--color-heading)]">${esc(ind.name)}${ind.description ? ` <span class="text-[var(--color-text-faint)]">\u2014 ${esc(ind.description)}</span>` : ''}</p>
            <div class="text-right"><p class="text-xs font-bold text-[var(--color-heading)] tabular-nums">${typeof ind.value === 'number' ? ind.value.toFixed(2) : esc(ind.value)}</p>
              <span class="text-[10px] font-bold uppercase" style="color:${ind.signal === 'buy' || ind.signal === 'bullish' ? 'var(--color-accent)' : ind.signal === 'sell' || ind.signal === 'bearish' ? 'var(--color-danger)' : 'var(--color-text-muted)'}">${esc(ind.signal)}</span></div></div>`).join('')}</div>` : ''}
        ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">${esc(d.summary)}</p>` : ''}</div>`;
  },

  momentum_scan: (cd) => {
    const d = cd.data;
    const sigs = (d.signals ?? []) as any[];
    const sigClr: Record<string, string> = { strong_buy: 'var(--color-accent)', buy: 'var(--color-accent)', neutral: 'var(--color-text-muted)', sell: 'var(--color-danger)', strong_sell: 'var(--color-danger)' };
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">speed</span> ${esc(cd.title)}</h4>
        ${d.market_breadth != null ? `<div class="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
          <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">Market Breadth</p>
          <div class="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden"><div class="h-full rounded-full bg-[var(--color-accent)]" style="width:${d.market_breadth}%"></div></div>
          <p class="text-xs text-[var(--color-text-muted)] mt-1">${d.market_breadth.toFixed(0)}% advancing</p></div>` : ''}
        <table class="w-full text-xs"><thead><tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
          <th class="px-3 py-2 text-left font-bold">Ticker</th><th class="px-3 py-2 text-right font-bold">Price</th>
          <th class="px-3 py-2 text-right font-bold">Chg%</th><th class="px-3 py-2 text-right font-bold">RSI</th>
          <th class="px-3 py-2 text-center font-bold">Signal</th></tr></thead>
        <tbody>${sigs.map(s => `<tr class="border-b border-[var(--color-border)] last:border-0">
          <td class="px-3 py-2.5"><span class="font-bold text-[var(--color-heading)]">${esc(s.ticker)}</span>${s.name ? ` <span class="text-[var(--color-text-muted)] hidden sm:inline">${esc(s.name)}</span>` : ''}</td>
          <td class="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">${s.price != null ? usd(s.price) : '\u2014'}</td>
          <td class="px-3 py-2.5 text-right font-medium tabular-nums" style="color:${clr(s.change_pct ?? 0)}">${s.change_pct != null ? pct(s.change_pct) : '\u2014'}</td>
          <td class="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">${s.rsi?.toFixed(0) ?? '\u2014'}</td>
          <td class="px-3 py-2.5 text-center"><span class="text-[10px] font-bold px-2 py-0.5 rounded-full" style="color:${sigClr[s.signal] ?? 'var(--color-text-muted)'};background:color-mix(in srgb, ${sigClr[s.signal] ?? 'var(--color-text-muted)'} 15%, transparent)">${esc((s.signal ?? '').replace(/_/g, ' '))}</span></td></tr>`).join('')}</tbody></table></div>`;
  },

  earnings_analysis: (cd) => {
    const d = cd.data;
    const evts = (d.events ?? []) as any[];
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">event</span> ${esc(cd.title)}</h4>
        <div class="space-y-3">${evts.map(e => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-4 border border-[var(--color-border)]">
          <div class="flex items-center justify-between mb-2"><div class="flex items-center gap-2">
            <span class="font-bold text-sm text-[var(--color-heading)]">${esc(e.ticker)}</span>
            <span class="text-xs text-[var(--color-text-muted)]">${esc(e.name)}</span></div>
            ${e.sentiment ? `<span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full" style="color:${e.sentiment.includes('bull') ? 'var(--color-accent)' : e.sentiment.includes('bear') ? 'var(--color-danger)' : 'var(--color-text-muted)'};background:color-mix(in srgb, currentColor 15%, transparent)">${esc(e.sentiment.replace(/-/g, ' '))}</span>` : ''}</div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">${[
            { label: 'Date', value: `${e.date} ${e.time ?? ''}` },
            e.est_eps && { label: 'Est. EPS', value: e.est_eps },
            e.whisper && { label: 'Whisper', value: e.whisper },
            e.options_implied_move && { label: 'Options', value: e.options_implied_move },
          ].filter(Boolean).map((f: any) => `<div><p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">${f.label}</p><p class="text-[var(--color-heading)] font-medium">${esc(f.value)}</p></div>`).join('')}</div>
          ${e.relevance ? `<p class="text-[10px] text-[var(--color-primary)] mt-2 font-medium">${esc(e.relevance)}</p>` : ''}</div>`).join('')}</div></div>`;
  },

  market_news: (cd) => {
    const d = cd.data;
    const articles = (d.articles ?? []) as any[];
    const sClr: Record<string, string> = { positive: 'var(--color-accent)', negative: 'var(--color-danger)', neutral: 'var(--color-text-muted)' };
    const sIcon: Record<string, string> = { positive: 'trending_up', negative: 'trending_down', neutral: 'trending_flat' };
    const pos = articles.filter((a: any) => a.sentiment === 'positive').length;
    const neg = articles.filter((a: any) => a.sentiment === 'negative').length;
    const neu = articles.length - pos - neg;
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
      <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">feed</span> ${esc(cd.title)}</h4>
      <div class="flex gap-1 h-1.5 rounded-full overflow-hidden mb-1">${pos ? `<div class="bg-[var(--color-accent)] rounded-full" style="flex:${pos}"></div>` : ''}${neu ? `<div class="bg-[var(--color-text-muted)] rounded-full" style="flex:${neu}"></div>` : ''}${neg ? `<div class="bg-[var(--color-danger)] rounded-full" style="flex:${neg}"></div>` : ''}</div>
      <div class="flex justify-between mb-4 text-[9px] text-[var(--color-text-faint)]"><span>${pos} positive</span><span>${neu} neutral</span><span>${neg} negative</span></div>
      <div class="space-y-2">${articles.map((a: any) => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]"><div class="flex items-start gap-2"><span class="material-symbols-outlined text-sm mt-0.5" style="color:${sClr[a.sentiment] ?? sClr.neutral}">${sIcon[a.sentiment] ?? 'trending_flat'}</span><div class="flex-1"><p class="text-xs text-[var(--color-heading)] font-medium">${esc(a.title)}</p>${a.summary ? `<p class="text-[10px] text-[var(--color-text-muted)] mt-1">${esc(a.summary)}</p>` : ''}<div class="flex gap-2 mt-1">${a.source_name ? `<span class="text-[10px] text-[var(--color-text-faint)]">${esc(a.source_name)}</span>` : ''}${a.symbols?.length ? `<span class="text-[10px] font-bold text-[var(--color-primary)]">${a.symbols.join(', ')}</span>` : ''}</div></div></div></div>`).join('')}</div></div>`;
  },

  news_analysis: (cd) => {
    const d = cd.data;
    const insights = (d.insights ?? []) as any[];
    const risks = (d.key_risks ?? []) as string[];
    const opps = (d.opportunities ?? []) as string[];
    const sC3: Record<string, string> = { bullish: 'var(--color-accent)', bearish: 'var(--color-danger)', neutral: 'var(--color-text-muted)' };
    const sI3: Record<string, string> = { bullish: 'trending_up', bearish: 'trending_down', neutral: 'trending_flat' };
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
      <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">query_stats</span> ${esc(cd.title)}</h4>
      ${d.sentiment_score != null ? `<div class="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)] text-center"><p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Overall Market Sentiment</p><p class="text-lg font-bold text-[var(--color-heading)] capitalize">${esc(d.overall_sentiment ?? 'neutral')}</p><div class="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden mt-2 mx-auto max-w-48"><div class="h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-text-muted)] to-[var(--color-accent)]" style="width:${d.sentiment_score}%"></div></div></div>` : ''}
      <div class="space-y-3">${insights.map((ins: any) => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]"><div class="flex items-start gap-2 mb-1"><span class="material-symbols-outlined text-sm mt-0.5" style="color:${sC3[ins.sentiment] ?? sC3.neutral}">${sI3[ins.sentiment] ?? 'trending_flat'}</span><div class="flex-1"><div class="flex items-center gap-2"><p class="text-xs text-[var(--color-heading)] font-bold">${esc(ins.theme)}</p>${ins.confidence != null ? `<span class="text-[9px] text-[var(--color-text-faint)]">${Math.round(ins.confidence * 100)}%</span>` : ''}</div><p class="text-[11px] text-[var(--color-text-muted)] mt-1">${esc(ins.summary)}</p></div></div>${ins.affected_tickers?.length ? `<div class="ml-5 flex flex-wrap gap-1 mt-1">${ins.affected_tickers.map((t: string) => `<span class="text-[9px] font-bold text-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_10%,transparent)] px-1.5 py-0.5 rounded">${esc(t)}</span>`).join('')}</div>` : ''}${ins.action_suggestion ? `<p class="ml-5 text-[10px] text-[var(--color-accent)] font-medium mt-1">${esc(ins.action_suggestion)}</p>` : ''}</div>`).join('')}</div>
      ${risks.length || opps.length ? `<div class="grid grid-cols-2 gap-3 mt-4">${risks.length ? `<div class="rounded-lg p-3 border border-[var(--color-danger)]/20" style="background:rgba(239,68,68,0.05)"><p class="text-[10px] uppercase font-bold text-[var(--color-danger)] mb-2">Key Risks</p><ul class="space-y-1">${risks.map(r => `<li class="text-[10px] text-[var(--color-text-muted)] flex items-start gap-1"><span class="text-[var(--color-danger)]">\u2022</span>${esc(r)}</li>`).join('')}</ul></div>` : ''}${opps.length ? `<div class="rounded-lg p-3 border border-[var(--color-accent)]/20" style="background:rgba(16,185,129,0.05)"><p class="text-[10px] uppercase font-bold text-[var(--color-accent)] mb-2">Opportunities</p><ul class="space-y-1">${opps.map(o => `<li class="text-[10px] text-[var(--color-text-muted)] flex items-start gap-1"><span class="text-[var(--color-accent)]">\u2022</span>${esc(o)}</li>`).join('')}</ul></div>` : ''}</div>` : ''}</div>`;
  },

  news_impact: (cd) => {
    const d = cd.data;
    const nw=(d.news??[]) as any[];const sI2:Record<string,string>={bullish:'trending_up',bearish:'trending_down',neutral:'trending_flat'};const sC2:Record<string,string>={bullish:'var(--color-accent)',bearish:'var(--color-danger)',neutral:'var(--color-text-muted)'};return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"><h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">newspaper</span> ${esc(cd.title)}</h4>${d.sentiment_score!=null?`<div class="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)] text-center"><p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Overall</p><p class="text-lg font-bold text-[var(--color-heading)] capitalize">${esc(d.overall_sentiment??'neutral')}</p><div class="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden mt-2 mx-auto max-w-48"><div class="h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-text-muted)] to-[var(--color-accent)]" style="width:${d.sentiment_score}%"></div></div></div>`:''}<div class="space-y-2">${nw.map((n:any)=>`<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]"><div class="flex items-start gap-2"><span class="material-symbols-outlined text-sm mt-0.5" style="color:${sC2[n.sentiment]??sC2.neutral}">${sI2[n.sentiment]??'trending_flat'}</span><div class="flex-1"><p class="text-xs text-[var(--color-heading)] font-medium">${esc(n.headline)}</p><div class="flex gap-2 mt-1">${n.source?`<span class="text-[10px] text-[var(--color-text-faint)]">${esc(n.source)}</span>`:''}${n.tickers?.length?`<span class="text-[10px] font-bold text-[var(--color-primary)]">${n.tickers.join(', ')}</span>`:''}</div></div></div></div>`).join('')}</div></div>`;
  },

  comparison_table: (cd) => {
    const d = cd.data;
    const stocks = (d.stocks ?? []) as any[];
    const summary = d.summary as string | undefined;
    const metricLabels: Record<string, string> = { price: 'Price', change_pct: 'Change', pe_ratio: 'P/E', ps_ratio: 'P/S', market_cap: 'Mkt Cap', revenue_growth: 'Rev Growth', dividend_yield: 'Div Yield', rsi: 'RSI', signal: 'Signal' };
    const metricOrder = ['price', 'change_pct', 'pe_ratio', 'ps_ratio', 'market_cap', 'revenue_growth', 'dividend_yield', 'rsi', 'signal'];
    const activeMetrics = metricOrder.filter(m => stocks.some((s: any) => s[m] != null));
    const fmtCell = (metric: string, v: unknown): string => {
      if (v == null) return `<span class="text-[var(--color-text-faint)]">\u2014</span>`;
      if (metric === 'price') return `<span class="font-medium text-[var(--color-heading)]">${usd(Number(v))}</span>`;
      if (metric === 'change_pct') { const n = Number(v); return `<span class="font-medium" style="color:${clr(n)}">${pct(n)}</span>`; }
      if (metric === 'signal') { const s = String(v).toLowerCase(); const c = s === 'buy' ? 'var(--color-accent)' : s === 'sell' ? 'var(--color-danger)' : 'var(--color-warning)'; return `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase" style="color:${c};background:color-mix(in srgb, ${c} 15%, transparent)">${esc(v)}</span>`; }
      if (typeof v === 'number') return `<span class="text-[var(--color-heading)]">${v.toFixed(2)}</span>`;
      return `<span class="text-[var(--color-heading)]">${esc(v)}</span>`;
    };
    if (stocks.length === 0) {
      return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"><h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2"><span class="material-symbols-outlined text-sm">compare_arrows</span> ${esc(cd.title)}</h4><p class="text-xs text-[var(--color-text-muted)]">${esc(summary ?? 'No comparison data available.')}</p></div>`;
    }
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
      <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">compare_arrows</span> ${esc(cd.title)}</h4>
      ${summary ? `<p class="text-xs text-[var(--color-text-muted)] mb-4">${esc(summary)}</p>` : ''}
      <div class="overflow-x-auto"><table class="w-full text-xs"><thead><tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]"><th class="px-2 py-2 text-left font-bold">Metric</th>${stocks.map((s: any) => `<th class="px-2 py-2 text-right font-bold text-[var(--color-heading)]">${esc(s.ticker ?? s.symbol ?? '')}</th>`).join('')}</tr></thead>
      <tbody>${activeMetrics.map(metric => `<tr class="border-b border-[var(--color-border)]/50"><td class="px-2 py-1.5 text-[10px] uppercase font-bold text-[var(--color-text-faint)]">${metricLabels[metric] ?? metric}</td>${stocks.map((s: any) => `<td class="px-2 py-1.5 text-right">${fmtCell(metric, s[metric])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  },
};
