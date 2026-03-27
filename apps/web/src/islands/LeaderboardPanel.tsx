import { useState } from 'react';

interface LeaderUser {
  rank: number;
  name: string;
  avatar: string;
  returnYtd: string;
  winRate: string;
  followers: number;
}

const users: LeaderUser[] = [
  { rank: 1, name: 'InvestorPro', avatar: 'IP', returnYtd: '+24.3%', winRate: '78%', followers: 3200 },
  { rank: 2, name: 'AlphaSeeker', avatar: 'AS', returnYtd: '+21.7%', winRate: '72%', followers: 2100 },
  { rank: 3, name: 'YieldHunter', avatar: 'YH', returnYtd: '+18.9%', winRate: '81%', followers: 1850 },
  { rank: 4, name: 'SteadyEddie', avatar: 'SE', returnYtd: '+15.2%', winRate: '69%', followers: 940 },
  { rank: 5, name: 'MarketOwl', avatar: 'MO', returnYtd: '+13.8%', winRate: '65%', followers: 720 },
];

const medalColors: Record<number, string> = {
  1: 'linear-gradient(135deg, #ffd700, #ffaa00)',
  2: 'linear-gradient(135deg, #c0c0c0, #9a9a9a)',
  3: 'linear-gradient(135deg, #cd7f32, #a0622e)',
};

interface LeaderboardPanelProps {
  demo?: boolean;
}

export default function LeaderboardPanel({ demo = false }: LeaderboardPanelProps) {
  const [period, setPeriod] = useState<'ytd' | 'month'>('ytd');

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--color-heading)]">Top Investors</h3>
        <div className="flex gap-1 rounded-lg bg-[var(--color-surface-alt)] p-0.5">
          {(['ytd', 'month'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className="rounded-md px-2 py-1 text-[10px] font-medium transition-colors"
              style={{
                backgroundColor: period === p ? 'var(--color-surface-raised)' : 'transparent',
                color: period === p ? 'var(--color-text)' : 'var(--color-text-muted)',
              }}
            >
              {p === 'ytd' ? 'YTD' : '30D'}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        {users.map((u) => (
          <div
            key={u.rank}
            className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 transition-colors hover:border-[var(--color-border-hover)]"
          >
            <div
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
              style={{
                background: medalColors[u.rank] || 'var(--color-surface-alt)',
                color: u.rank <= 3 ? '#fff' : 'var(--color-text-muted)',
              }}
            >
              {u.rank}
            </div>

            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)]/15 text-[10px] font-bold text-[var(--color-primary)]">
              {u.avatar}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-[var(--color-text)]">{u.name}</p>
              <p className="text-[10px] text-[var(--color-text-muted)]">Win rate {u.winRate}</p>
            </div>

            <div className="text-right">
              <p className="text-sm font-semibold text-[var(--color-accent)]">{u.returnYtd}</p>
              <p className="flex items-center justify-end gap-0.5 text-[10px] text-[var(--color-text-muted)]">
                <span className="material-symbols-outlined" style={{ fontSize: '12px' }}>group</span>
                {u.followers.toLocaleString()}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
