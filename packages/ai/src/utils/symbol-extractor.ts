/**
 * Recursively extract stock ticker symbols from card data.
 * Looks for fields named 'ticker', 'tickers', or 'symbol' at any nesting depth.
 */
export function extractSymbols(data: Record<string, unknown>): string[] {
  const symbols = new Set<string>();

  function walk(obj: unknown): void {
    if (obj == null || typeof obj !== 'object') return;

    if (Array.isArray(obj)) {
      for (const item of obj) walk(item);
      return;
    }

    const record = obj as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if ((key === 'ticker' || key === 'symbol') && typeof value === 'string' && value.length > 0) {
        symbols.add(value.toUpperCase());
      } else if (key === 'tickers' && Array.isArray(value)) {
        for (const t of value) {
          if (typeof t === 'string' && t.length > 0) symbols.add(t.toUpperCase());
        }
      } else {
        walk(value);
      }
    }
  }

  walk(data);
  return [...symbols].sort();
}
