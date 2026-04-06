/**
 * Safely extract a number from AI-generated card data.
 * AI may return strings ("2.5"), null, undefined, objects, or NaN.
 * TypeScript `as number` casts don't protect at runtime.
 */
export function safeNum(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
