/**
 * Generic camelCase ↔ snake_case transformers.
 *
 * Convention (from CLAUDE.md):
 *   - Database columns: snake_case
 *   - TypeScript/Drizzle fields: camelCase
 *   - API request/response: snake_case
 *
 * Usage:
 *   const apiResponse = toSnake(drizzleRow);   // camelCase → snake_case
 *   const dbInput = toCamel(apiBody);           // snake_case → camelCase
 */

/** Convert camelCase string to snake_case. */
export function camelToSnake(str: string): string {
  return str.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

/** Convert snake_case string to camelCase. */
export function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
}

/**
 * Transform all keys of an object from camelCase to snake_case.
 * Used for: Drizzle row → API response.
 */
export function toSnake<T extends Record<string, unknown>>(
  obj: T,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    result[camelToSnake(key)] = value;
  }
  return result;
}

/**
 * Transform all keys of an object from snake_case to camelCase.
 * Used for: API request body → Drizzle input.
 */
export function toCamel<T extends Record<string, unknown>>(
  obj: T,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    result[snakeToCamel(key)] = value;
  }
  return result;
}

/**
 * Transform an array of objects from camelCase to snake_case.
 */
export function toSnakeArray<T extends Record<string, unknown>>(
  arr: T[],
): Record<string, unknown>[] {
  return arr.map(toSnake);
}
