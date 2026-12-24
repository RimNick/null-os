const grouped = new Map<string, Intl.NumberFormat>();
/** "1,234.50", the same as toLocaleString('en-US') with these digits. That call sets up a new formatter every time, and matches show rolling numbers on every frame. */
function group(v: number, min: number, max = min) {
  const key = `${min}:${max}`;
  let f = grouped.get(key);
  if (!f) grouped.set(key, (f = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })));
  return f.format(v);
}

export const usd = (v: number, digits = 2) => (v < 0 ? '-' : '') + '$' + group(Math.abs(v), digits);

export const signedUsd = (v: number) => (v > 0 ? '+' : '') + usd(v);
export const pct = (v: number, digits = 2) => `${(v * 100).toFixed(digits)}%`;
export const signedPct = (v: number, digits = 2) => (v > 0 ? '+' : '') + pct(v, digits);

export function price(v: number) {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1000) return group(v, 2);
  if (v >= 1) return v.toFixed(v >= 100 ? 2 : 4);
  if (v >= 0.01) return v.toFixed(5);
  return v.toPrecision(4);
}

export function qty(v: number) {
  if (v >= 1000) return group(v, 0);
  if (v >= 1) return v.toFixed(3);
  return v.toPrecision(4);
}

export function compact(v: number) {
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
}

export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Simulated market time of day (fictional session clock). */
export function simTime(ms: number) {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
}

/** Friendly direction label: "Up 1.23%", "Down 0.40%", "Flat". */
export function upDown(v: number, digits = 2) {
  if (!Number.isFinite(v) || Math.abs(v) < 0.5 * 10 ** -(digits + 2)) return 'Flat';
  return `${v > 0 ? 'Up' : 'Down'} ${(Math.abs(v) * 100).toFixed(digits)}%`;
}

/** 1 -> "1st", 2 -> "2nd" ... */
export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
