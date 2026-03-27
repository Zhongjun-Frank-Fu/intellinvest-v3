import { useState, useEffect, useRef } from 'react';

interface GenerationProgressProps {
  demo?: boolean;
}

const steps = [
  { label: 'Strategy generated', duration: 2000 },
  { label: 'Creating action tactics', duration: 3000 },
  { label: 'Building daily tasks', duration: 3000 },
];

export default function GenerationProgress({ demo = false }: GenerationProgressProps) {
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [done, setDone] = useState(false);
  const rafRef = useRef<number>(0);
  const startRef = useRef<number>(0);

  const totalDuration = steps.reduce((sum, s) => sum + s.duration, 0);

  useEffect(() => {
    if (!demo) return;

    startRef.current = performance.now();

    function tick(now: number) {
      const elapsed = now - startRef.current;
      const pct = Math.min((elapsed / totalDuration) * 100, 100);
      setProgress(pct);

      let accumulated = 0;
      let step = 0;
      for (let i = 0; i < steps.length; i++) {
        accumulated += steps[i].duration;
        if (elapsed >= accumulated) {
          step = i + 1;
        }
      }
      setCurrentStep(step);

      if (pct >= 100) {
        setDone(true);
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [demo]);

  const remaining = Math.max(0, Math.ceil((totalDuration - (totalDuration * progress) / 100) / 1000));

  return (
    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-sm">
      <p className="mb-4 text-sm font-medium text-[var(--color-heading)]">
        {done ? 'Your investment plan is ready!' : 'Setting up your investment plan\u2026'}
      </p>

      <div className="mb-4 flex items-center gap-3">
        <div
          className="h-2 flex-1 rounded-full bg-[var(--color-surface-inset)]"
          role="progressbar"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Generation progress: ${Math.round(progress)}%`}
        >
          <div
            className="h-2 rounded-full bg-[var(--color-primary)]"
            style={{ width: `${progress}%`, transition: 'width 100ms linear' }}
          />
        </div>
        <span className="text-sm font-medium text-[var(--color-text-muted)]">
          {Math.round(progress)}%
        </span>
      </div>

      <ul className="mb-4 space-y-2">
        {steps.map((step, i) => {
          const isDone = currentStep > i;
          const isActive = currentStep === i && !done;
          return (
            <li key={step.label} className="flex items-center gap-2 text-sm">
              {isDone ? (
                <span className="material-symbols-outlined text-base text-[var(--color-accent)]" aria-hidden="true">check_circle</span>
              ) : isActive ? (
                <span className="material-symbols-outlined animate-spin text-base text-[var(--color-primary)]" aria-hidden="true">sync</span>
              ) : (
                <span className="material-symbols-outlined text-base text-[var(--color-text-muted)]" aria-hidden="true">schedule</span>
              )}
              <span className={isDone ? 'text-[var(--color-accent)]' : isActive ? 'text-[var(--color-text)]' : 'text-[var(--color-text-muted)]'}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ul>

      {done ? (
        <a
          href="/strategy"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          View Strategy
          <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span>
        </a>
      ) : (
        <p className="text-xs text-[var(--color-text-muted)]">
          Estimated time remaining: ~{remaining}s
        </p>
      )}
    </div>
  );
}
