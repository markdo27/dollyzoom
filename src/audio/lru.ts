// Tiny least-recently-used cache with an entry cap and a byte budget (rendered songs are big).

export interface Lru<K, V> {
  get(key: K): V | undefined;
  set(key: K, value: V, bytes: number): void;
  has(key: K): boolean;
  readonly size: number;
  readonly bytes: number;
  keys(): K[];
  clear(): void;
}

export function createLru<K, V>(maxEntries: number, maxBytes = Number.POSITIVE_INFINITY): Lru<K, V> {
  // A Map iterates in insertion order, so the first key is always the least recently used.
  const entries = new Map<K, { readonly value: V; readonly bytes: number }>();
  let total = 0;

  const evict = (): void => {
    while (entries.size > Math.max(1, maxEntries) || (entries.size > 1 && total > maxBytes)) {
      const oldest = entries.keys().next().value as K;
      total -= entries.get(oldest)?.bytes ?? 0;
      entries.delete(oldest);
    }
  };

  return {
    get(key) {
      const e = entries.get(key);
      if (!e) return undefined;
      entries.delete(key);
      entries.set(key, e);
      return e.value;
    },
    set(key, value, bytes) {
      const old = entries.get(key);
      if (old) {
        total -= old.bytes;
        entries.delete(key);
      }
      entries.set(key, { value, bytes });
      total += bytes;
      evict();
    },
    has: (key) => entries.has(key),
    get size() {
      return entries.size;
    },
    get bytes() {
      return total;
    },
    keys: () => [...entries.keys()],
    clear() {
      entries.clear();
      total = 0;
    },
  };
}
