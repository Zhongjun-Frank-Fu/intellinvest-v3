import React, { useState, useEffect, Component } from 'react';
import { getApiBaseUrl } from '../lib/api-client';

/* ─── Error Boundary ─── */
class ErrorBound extends Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) return (
      <div className="text-center py-16 text-[var(--color-text-muted)]">
        <p className="text-sm mb-2">Report failed to load</p>
        <button onClick={() => window.location.reload()} className="text-xs text-[var(--color-primary)] underline">Retry</button>
      </div>
    );
    return this.props.children;
  }
}

const typeColor: Record<string, string> = { performance: 'var(--color-accent)', risk: 'var(--color-warning)', tax: 'var(--color-primary)', backtest: 'var(--color-text-muted)' };
const trendIcon: Record<string, { icon: string; color: string }> = {
  up: { icon: 'trending_up', color: 'var(--color-accent)' },
  down: { icon: 'trending_down', color: 'var(--color-danger)' },
  neutral: { icon: 'trending_flat', color: 'var(--color-text-muted)' },
};

function ReportInner() {
  const [id, setId] = useState('');
  const [open, setOpen] = useState<Set<number>>(new Set([0]));
  const [report, setReport] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [perf, setPerf] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setId(new URLSearchParams(window.location.search).get('id') ?? 'rpt-001');
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetch(`${getApiBaseUrl()}/v3/reports/${id}`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (json?.data) {
          setReport(json.data.report ?? json.data);
          setDetail(json.data.detail ?? json.data);
          setPerf(json.data.performanceHistory ?? json.data.performance_history ?? []);
        }
      })
      .catch(() => { /* API unavailable — report/detail stay null */ })
      .finally(() => setLoading(false));
  }, [id]);

  if (!id || loading) return (
    <div className="flex items-center justify-center py-16 text-[var(--color-text-muted)]">
      <span className="material-symbols-outlined text-sm animate-spin mr-2">progress_activity</span>
      Loading report...
    </div>
  );

  if (!report || !detail) return (
    <div className="text-center py-16 text-[var(--color-text-muted)]">
      <span className="material-symbols-outlined text-4xl block mb-2">description</span>
      <p className="text-sm">Report not found</p>
      <a href="/reports" className="text-xs text-[var(--color-primary)] no-underline mt-2 inline-block">← Back to Reports</a>
    </div>
  );

  const color = typeColor[report.type] || 'var(--color-primary)';

  return (
    <div className="flex flex-col lg:flex-row gap-6 max-w-7xl mx-auto">
      {/* Main */}
      <div className="flex-1 flex flex-col gap-6">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2">
          <a href="/reports" className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-primary)] transition-colors flex items-center gap-1 no-underline">
            <span className="material-symbols-outlined text-sm">arrow_back</span> Reports
          </a>
          <span className="text-xs text-[var(--color-text-muted)]">/</span>
          <span className="text-xs text-[var(--color-heading)]">{report.title}</span>
        </div>

        {/* Header */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="flex flex-col sm:flex-row items-start justify-between gap-4 mb-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg flex items-center justify-center" style={{ background: `${color}15` }}>
                <span className="material-symbols-outlined text-2xl" style={{ color }}>{report.icon}</span>
              </div>
              <div>
                <h1 className="text-xl font-bold text-[var(--color-heading)]">{report.title}</h1>
                <p className="text-sm text-[var(--color-text-muted)] mt-0.5">{report.subtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
              <span className="material-symbols-outlined text-sm">calendar_today</span>
              {new Date(report.generated_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
            </div>
          </div>

          {/* Metrics grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(detail.metrics || []).map((m: any) => {
              const t = trendIcon[m.trend ?? 'neutral'];
              return (
                <div key={m.label} className="rounded-lg bg-[var(--color-surface-inset)] p-3">
                  <p className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wider">{m.label}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <p className="text-sm font-semibold text-[var(--color-heading)] tabular-nums">{m.value}</p>
                    <span className="material-symbols-outlined text-sm" style={{ color: t.color }}>{t.icon}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Performance chart (performance type only) */}
        {report.type === 'performance' && (
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 card-interactive">
            <h2 className="text-lg font-semibold text-[var(--color-heading)] mb-6">Performance vs Benchmark</h2>
            <div className="flex items-end gap-3 h-48">
              {perf.map((m) => (
                <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                  <div className="w-full flex items-end justify-center gap-1 h-40">
                    <div className={`w-5 rounded-t transition-all bar-animate ${m.portfolio >= 0 ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-danger)]'}`}
                      style={{ height: `${Math.abs(m.portfolio) * 20}px` }} />
                    <div className={`w-5 rounded-t transition-all bar-animate ${m.benchmark >= 0 ? 'bg-[var(--color-border-hover)]' : 'bg-[var(--color-danger)]/50'}`}
                      style={{ height: `${Math.abs(m.benchmark) * 20}px` }} />
                  </div>
                  <span className="text-xs text-[var(--color-text-muted)]">{m.month}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Executive Summary */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <h2 className="text-sm font-semibold text-[var(--color-heading)] mb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-[var(--color-primary)]">summarize</span>
            Executive Summary
          </h2>
          <p className="text-sm text-[var(--color-text)] leading-relaxed">{detail.summary}</p>
        </div>

        {/* Collapsible Sections */}
        {(detail.sections || []).map((section: any, i: number) => (
          <div key={i} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
            <button onClick={() => setOpen(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n; })}
              className="w-full flex items-center justify-between p-5 text-left hover:bg-[var(--color-surface-inset)] transition-colors">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-base text-[var(--color-primary)]">{section.icon}</span>
                <span className="text-sm font-semibold text-[var(--color-heading)]">{section.title}</span>
              </div>
              <span className="material-symbols-outlined text-sm text-[var(--color-text-muted)] transition-transform" style={{ transform: open.has(i) ? 'rotate(180deg)' : '' }}>expand_more</span>
            </button>
            {open.has(i) && (
              <div className="px-5 pb-5 pl-12">
                <p className="text-sm text-[var(--color-text)] leading-relaxed">{section.content}</p>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Sidebar */}
      <aside className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-6">
        {/* Export */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-sm font-semibold text-[var(--color-heading)] mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-[var(--color-primary)]">download</span> Export
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {['PDF', 'CSV', 'JSON', 'Share'].map(fmt => (
              <button key={fmt} onClick={() => {
                if (fmt === 'Share') { navigator.clipboard?.writeText(window.location.href); }
                (window as any).showToast?.(`${fmt === 'Share' ? 'Link copied' : fmt + ' exported'}`, 'success');
              }}
                className="flex items-center justify-center gap-1.5 p-2.5 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] hover:border-[var(--color-primary)]/50 transition-colors text-xs text-[var(--color-text-muted)] hover:text-[var(--color-heading)] btn-press">
                <span className="material-symbols-outlined text-base">{fmt === 'PDF' ? 'picture_as_pdf' : fmt === 'CSV' ? 'table_view' : fmt === 'JSON' ? 'data_object' : 'share'}</span>
                {fmt}
              </button>
            ))}
          </div>
        </div>

        {/* Regenerate CTA */}
        <a data-astro-reload href={`/chat?intent=generate-report&report_id=${id}&from=reports&source=system`}
          className="rounded-xl border border-[var(--color-primary)]/30 bg-gradient-to-br from-[var(--color-primary)]/5 to-[var(--color-accent)]/5 p-5 no-underline block btn-press">
          <div className="flex items-center gap-3 mb-2">
            <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
            <h3 className="text-sm font-semibold text-[var(--color-heading)]">Discuss with AI</h3>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
            Ask follow-up questions, get deeper analysis, or regenerate this report with updated data.
          </p>
          <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)]">
            Open Chat <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </span>
        </a>

        {/* Report Info */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-sm font-semibold text-[var(--color-heading)] mb-3">Report Info</h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-[var(--color-text-muted)]">Type</span><span className="text-[var(--color-heading)] capitalize">{report.type}</span></div>
            <div className="flex justify-between"><span className="text-[var(--color-text-muted)]">Period</span><span className="text-[var(--color-heading)]">{report.subtitle}</span></div>
            <div className="flex justify-between"><span className="text-[var(--color-text-muted)]">Generated</span><span className="text-[var(--color-heading)]">{new Date(report.generated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span></div>
            <div className="flex justify-between"><span className="text-[var(--color-text-muted)]">Source</span><span className="text-[var(--color-heading)]">AI Generated</span></div>
          </div>
        </div>
      </aside>
    </div>
  );
}

export default function ReportDetail() {
  return <ErrorBound><ReportInner /></ErrorBound>;
}
