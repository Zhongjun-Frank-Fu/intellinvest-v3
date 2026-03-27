import { useState } from 'react';

interface CloneDialogProps {
  strategyName?: string;
  isOpen: boolean;
  onClose: () => void;
}

const riskOptions = ['Conservative', 'Moderate', 'Aggressive'] as const;

export default function CloneDialog({ strategyName = 'Strategy', isOpen, onClose }: CloneDialogProps) {
  const [name, setName] = useState(`Copy of ${strategyName}`);
  const [risk, setRisk] = useState<string>('Moderate');
  const [cloning, setCloning] = useState(false);

  if (!isOpen) return null;

  function handleClone() {
    setCloning(true);
    setTimeout(() => {
      setCloning(false);
      onClose();
    }, 800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="fixed inset-0 bg-black/50" />
      <div
        className="relative w-full max-w-md rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-6 shadow-xl"
        style={{ animation: 'scale-in 200ms ease-out' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--color-heading)]">Clone Strategy</h2>
          <button onClick={onClose} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)]">
            <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>close</span>
          </button>
        </div>

        <p className="mb-1 text-sm text-[var(--color-text)]">
          Strategy: <span className="font-medium text-[var(--color-heading)]">{strategyName}</span>
        </p>
        <p className="mb-4 text-xs text-[var(--color-text-muted)]">
          This will create a copy in your strategies that you can customize.
        </p>

        <div className="space-y-3">
          <div>
            <label htmlFor="clone-name" className="mb-1 block text-sm font-medium text-[var(--color-heading)]">
              Name
            </label>
            <input
              id="clone-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="clone-risk" className="mb-1 block text-sm font-medium text-[var(--color-heading)]">
              Risk Tolerance
            </label>
            <select
              id="clone-risk"
              value={risk}
              onChange={(e) => setRisk(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
            >
              {riskOptions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-alt)]"
          >
            Cancel
          </button>
          <button
            onClick={handleClone}
            disabled={!name.trim() || cloning}
            className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity disabled:opacity-40"
          >
            {cloning ? 'Cloning...' : 'Clone'}
          </button>
        </div>
      </div>
    </div>
  );
}
