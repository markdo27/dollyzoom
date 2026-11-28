// Deep equality for plain settings data (objects, arrays, primitives), blind to key order:
// sanitize() can rebuild an object with its keys in a different order than the defaults.

/** JSON with object keys sorted, so key order never makes two equal values look different. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

export const sameValue = (a: unknown, b: unknown): boolean => stableJson(a) === stableJson(b);
