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

  news_impact: (cd) => {
    const d = cd.data;
    const nw=(d.news??[]) as any[];const sI2:Record<string,string>={bullish:'trending_up',bearish:'trending_down',neutral:'trending_flat'};const sC2:Record<string,string>={bullish:'var(--color-accent)',bearish:'var(--color-danger)',neutral:'var(--color-text-muted)'};return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"><h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">newspaper</span> ${esc(cd.title)}</h4>${d.sentiment_score!=null?`<div class="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)] text-center"><p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Overall</p><p class="text-lg font-bold text-[var(--color-heading)] capitalize">${esc(d.overall_sentiment??'neutral')}</p><div class="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden mt-2 mx-auto max-w-48"><div class="h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-text-muted)] to-[var(--color-accent)]" style="width:${d.sentiment_score}%"></div></div></div>`:''}<div class="space-y-2">${nw.map((n:any)=>`<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]"><div class="flex items-start gap-2"><span class="material-symbols-outlined text-sm mt-0.5" style="color:${sC2[n.sentiment]??sC2.neutral}">${sI2[n.sentiment]??'trending_flat'}</span><div class="flex-1"><p class="text-xs text-[var(--color-heading)] font-medium">${esc(n.headline)}</p><div class="flex gap-2 mt-1">${n.source?`<span class="text-[10px] text-[var(--color-text-faint)]">${esc(n.source)}</span>`:''}${n.tickers?.length?`<span class="text-[10px] font-bold text-[var(--color-primary)]">${n.tickers.join(', ')}</span>`:''}</div></div></div></div>`).join('')}</div></div>`;
  },
};
