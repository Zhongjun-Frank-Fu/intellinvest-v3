import { useState, useEffect, useCallback } from 'react';

interface Slide {
  tag: string;
  tagColor: string;
  title: string;
  subtitle: string;
  cta: string;
  ctaHref: string;
  icon: string;
  gradient: string;
}

interface Props {
  trendBias?: string;
  volatility?: string;
  topMover?: { symbol: string; changePct: string };
  topSector?: { sector: string; changePct: string };
  topNews?: { title: string };
  fearGreed?: number;
}

export default function HeroCarousel({ trendBias = 'bullish', volatility = 'normal', topMover, topSector, topNews, fearGreed = 72 }: Props) {
  const slides: Slide[] = [
    {
      tag: 'Featured Insight',
      tagColor: 'var(--color-primary)',
      title: `AI Market Outlook: ${trendBias === 'bullish' ? 'Bullish momentum continues' : trendBias === 'bearish' ? 'Caution advised' : 'Markets hold steady'}`,
      subtitle: `Trend bias: ${trendBias}, Volatility: ${volatility}. Click for full AI analysis.`,
      cta: 'Read Full Analysis',
      ctaHref: '/chat?intent=market-analysis&from=market&source=system',
      icon: 'auto_awesome',
      gradient: 'from-[var(--color-primary)]/30 via-[var(--color-surface-alt)] to-[var(--color-accent)]/10',
    },
    {
      tag: 'Top Mover',
      tagColor: 'var(--color-accent)',
      title: topMover ? `${topMover.symbol} surges ${topMover.changePct}%` : 'Top Market Movers Today',
      subtitle: 'See which stocks are making the biggest moves right now.',
      cta: 'View All Movers',
      ctaHref: '/market/movers',
      icon: 'trending_up',
      gradient: 'from-[var(--color-accent)]/20 via-[var(--color-surface-alt)] to-[var(--color-primary)]/10',
    },
    {
      tag: 'Sector Spotlight',
      tagColor: 'var(--color-warning)',
      title: topSector ? `${topSector.sector}: ${parseFloat(topSector.changePct) >= 0 ? '+' : ''}${topSector.changePct}% today` : 'Sector Performance Overview',
      subtitle: 'Dive into sector rotation and find opportunities.',
      cta: 'Explore Sectors',
      ctaHref: '/market/sectors',
      icon: 'donut_large',
      gradient: 'from-[var(--color-warning)]/15 via-[var(--color-surface-alt)] to-[var(--color-accent)]/10',
    },
    {
      tag: 'Breaking News',
      tagColor: 'var(--color-danger)',
      title: topNews?.title?.slice(0, 70) ?? 'Latest Financial News & Analysis',
      subtitle: 'Stay informed with AI-powered sentiment analysis on every article.',
      cta: 'View All News',
      ctaHref: '/market/news',
      icon: 'newspaper',
      gradient: 'from-[var(--color-danger)]/15 via-[var(--color-surface-alt)] to-[var(--color-primary)]/10',
    },
    {
      tag: 'Market Pulse',
      tagColor: fearGreed >= 60 ? 'var(--color-accent)' : fearGreed >= 40 ? 'var(--color-warning)' : 'var(--color-danger)',
      title: `Fear & Greed Index: ${fearGreed} — ${fearGreed >= 75 ? 'Extreme Greed' : fearGreed >= 60 ? 'Greed' : fearGreed >= 40 ? 'Neutral' : fearGreed >= 25 ? 'Fear' : 'Extreme Fear'}`,
      subtitle: 'Market sentiment dashboard with AI interpretation.',
      cta: 'Analyze Sentiment',
      ctaHref: '/chat?intent=sentiment-analysis&from=market&source=system',
      icon: 'speed',
      gradient: 'from-[var(--color-surface-inset)] via-[var(--color-surface-alt)] to-[var(--color-primary)]/10',
    },
  ];

  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  const next = useCallback(() => setCurrent((c) => (c + 1) % slides.length), [slides.length]);
  const prev = useCallback(() => setCurrent((c) => (c - 1 + slides.length) % slides.length), [slides.length]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(next, 8000);
    return () => clearInterval(timer);
  }, [paused, next]);

  const slide = slides[current]!;

  return (
    <div
      className="relative overflow-hidden rounded-2xl aspect-[16/9] sm:aspect-[21/9] bg-[var(--color-surface)] card-lift"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Background gradient */}
      <div className={`absolute inset-0 z-0 bg-gradient-to-br ${slide.gradient} transition-all duration-700`} />
      <div className="absolute inset-0 z-0 opacity-10">
        <div className="absolute top-8 right-8 w-64 h-64 rounded-full bg-[var(--color-primary)] blur-3xl" />
        <div className="absolute bottom-4 left-12 w-48 h-48 rounded-full bg-[var(--color-accent)] blur-3xl" />
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent z-[1]" />

      {/* Content */}
      <div className="absolute inset-0 z-10 flex items-end p-6 lg:p-8 dark-overlay-content">
        <div className="w-full" key={current}>
          <div className="flex items-center gap-3 mb-3">
            <span className="px-3 py-1 text-white text-[10px] font-bold uppercase tracking-widest rounded flex items-center gap-1.5"
              style={{ background: slide.tagColor }}>
              <span className="material-symbols-outlined text-sm">{slide.icon}</span>
              {slide.tag}
            </span>
            <span className="text-[10px] text-[var(--color-text-muted)]">{current + 1} / {slides.length}</span>
          </div>
          <h1 className="text-xl lg:text-2xl font-extrabold text-white leading-tight mb-2 max-w-2xl line-clamp-2">
            {slide.title}
          </h1>
          <p className="text-[var(--color-text-muted)] text-sm mb-4 max-w-xl leading-relaxed line-clamp-2">
            {slide.subtitle}
          </p>
          <a data-astro-reload href={slide.ctaHref}
            className="inline-flex items-center gap-2 bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-dark)] transition-colors px-5 py-2.5 rounded-lg font-bold text-sm no-underline btn-press btn-glow btn-icon-hover">
            {slide.cta} <span className="material-symbols-outlined text-lg">arrow_forward</span>
          </a>
        </div>
      </div>

      {/* Navigation arrows */}
      <button onClick={prev} className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/30 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black/50 transition-colors">
        <span className="material-symbols-outlined text-lg">chevron_left</span>
      </button>
      <button onClick={next} className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/30 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black/50 transition-colors">
        <span className="material-symbols-outlined text-lg">chevron_right</span>
      </button>

      {/* Dot indicators */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex gap-1.5">
        {slides.map((_, i) => (
          <button key={i} onClick={() => setCurrent(i)}
            className={`h-1.5 rounded-full transition-all duration-300 ${i === current ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/60'}`}
          />
        ))}
      </div>
    </div>
  );
}
