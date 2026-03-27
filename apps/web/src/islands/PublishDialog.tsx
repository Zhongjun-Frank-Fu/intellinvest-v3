import { useState } from 'react';

interface PublishDialogProps {
  strategyName?: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function PublishDialog({ strategyName = 'Strategy', isOpen, onClose }: PublishDialogProps) {
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [publishing, setPublishing] = useState(false);

  if (!isOpen) return null;

  function handlePublish() {
    setPublishing(true);
    setTimeout(() => {
      setPublishing(false);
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
          <h2 className="text-base font-semibold text-[var(--color-heading)]">Publish to Community</h2>
          <button onClick={onClose} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)]">
            <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>close</span>
          </button>
        </div>

        <p className="mb-4 text-sm text-[var(--color-text)]">
          Publishing <span className="font-medium text-[var(--color-heading)]">{strategyName}</span>
        </p>

        <div className="space-y-3">
          <div>
            <label htmlFor="pub-desc" className="mb-1 block text-sm font-medium text-[var(--color-heading)]">
              Description
            </label>
            <textarea
              id="pub-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your strategy for the community..."
              rows={3}
              className="w-full resize-none rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pub-tags" className="mb-1 block text-sm font-medium text-[var(--color-heading)]">
              Tags
            </label>
            <input
              id="pub-tags"
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="growth, tech, momentum"
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">Comma-separated</p>
          </div>

          <div>
            <p className="mb-1 text-sm font-medium text-[var(--color-heading)]">Visibility</p>
            <div className="flex gap-2">
              {(['public', 'followers'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setVisibility(v)}
                  className="flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition-colors"
                  style={{
                    borderColor: visibility === v ? 'var(--color-primary)' : 'var(--color-border)',
                    backgroundColor: visibility === v ? 'var(--color-primary)' : 'transparent',
                    color: visibility === v ? '#fff' : 'var(--color-text)',
                  }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                    {v === 'public' ? 'public' : 'group'}
                  </span>
                  {v === 'public' ? 'Public' : 'Followers Only'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg bg-[var(--color-warning)]/10 p-3">
          <span className="material-symbols-outlined shrink-0 text-[var(--color-warning)]" style={{ fontSize: '18px' }}>info</span>
          <p className="text-xs text-[var(--color-warning)]">Published strategies are visible to the community.</p>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-alt)]"
          >
            Cancel
          </button>
          <button
            onClick={handlePublish}
            disabled={publishing}
            className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity disabled:opacity-40"
          >
            {publishing ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>
    </div>
  );
}
