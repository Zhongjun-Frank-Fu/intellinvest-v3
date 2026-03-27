import { useState } from 'react';

interface ReviewFormProps {
  strategyId?: string;
  demo?: boolean;
}

const MAX_CHARS = 500;

export default function ReviewForm({ strategyId, demo = false }: ReviewFormProps) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [review, setReview] = useState('');
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit() {
    if (rating === 0) return;
    if (demo) {
      setSubmitted(true);
      return;
    }
    // TODO: API call
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center">
        <span className="material-symbols-outlined text-[var(--color-accent)]" style={{ fontSize: '36px' }}>check_circle</span>
        <p className="mt-2 text-sm font-medium text-[var(--color-heading)]">Review Submitted</p>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">Thanks for your feedback!</p>
        <button
          onClick={() => { setSubmitted(false); setRating(0); setReview(''); }}
          className="mt-3 text-xs font-medium text-[var(--color-primary)] hover:underline"
        >
          Write another
        </button>
      </div>
    );
  }

  const active = hover || rating;

  return (
    <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div>
        <p className="mb-2 text-sm font-medium text-[var(--color-heading)]">Your Rating</p>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={rating === star}
              onClick={() => setRating(star)}
              onMouseEnter={() => setHover(star)}
              onMouseLeave={() => setHover(0)}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              className="cursor-pointer transition-transform hover:scale-110"
            >
              <span
                className="material-symbols-outlined"
                style={{
                  fontSize: '28px',
                  color: star <= active ? 'var(--color-warning)' : 'var(--color-text-muted)',
                  fontVariationSettings: star <= active ? "'FILL' 1" : "'FILL' 0",
                  transition: 'color 150ms, font-variation-settings 150ms',
                }}
              >
                star
              </span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="review-text" className="mb-1 block text-sm font-medium text-[var(--color-heading)]">
          Review
        </label>
        <textarea
          id="review-text"
          value={review}
          onChange={(e) => setReview(e.target.value.slice(0, MAX_CHARS))}
          placeholder="Share your experience with this strategy..."
          rows={4}
          className="w-full resize-none rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
        />
        <p className="mt-1 text-right text-xs text-[var(--color-text-muted)]">
          {review.length}/{MAX_CHARS}
        </p>
      </div>

      <button
        onClick={handleSubmit}
        disabled={rating === 0}
        className="w-full rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity disabled:opacity-40"
      >
        Submit Review
      </button>
    </div>
  );
}
