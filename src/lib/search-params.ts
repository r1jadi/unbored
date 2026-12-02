/**
 * Search-param validation for routes, without a schema library.
 *
 * A route's `validateSearch` ships with every page (route settings are part of the
 * router), so these stay tiny. A value of the wrong type is dropped rather than
 * thrown: a malformed link opens the page without it instead of an error screen.
 */

/** The named params that are strings; everything else is left out. */
export function stringParams<K extends string>(
  search: Record<string, unknown>,
  keys: readonly K[],
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const key of keys) {
    const value = search[key];
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

/** One param that must be one of `allowed`, or nothing. */
export function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return allowed.find((option) => option === value);
}
