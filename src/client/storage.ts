/** Versioned, fault-tolerant local storage. Corrupt data falls back to defaults instead of crashing. */
export function load<T>(key: string, fallback: T, validate?: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: settings stay in memory for this session */
  }
}
export function remove(key: string) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}
