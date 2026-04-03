/**
 * CardPatch — P02-S8-T13: Immutable dot-path set utility for card data.
 *
 * Applies a patch object to a card using dot-path notation.
 * Only supports `set` operations (no delete/splice).
 * Returns a new object (structuredClone) — never mutates the original.
 *
 * Example:
 *   applyPatch(card, { 'data.price': 150.5, 'title': 'Updated' })
 *   → new card with card.data.price = 150.5 and card.title = 'Updated'
 */

export function applyPatch<T extends Record<string, unknown>>(
  card: T,
  patch: Record<string, unknown>,
): T {
  const cloned = structuredClone(card);

  for (const [dotPath, value] of Object.entries(patch)) {
    setByDotPath(cloned, dotPath, value);
  }

  return cloned;
}

/**
 * Set a value on an object using a dot-delimited path.
 * Creates intermediate objects as needed.
 */
function setByDotPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let current: Record<string, unknown> = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i]!;
    if (current[key] == null || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }

  const finalKey = keys[keys.length - 1]!;
  current[finalKey] = value;
}
