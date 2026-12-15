export const usd = (v: number, digits = 2) =>
  (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const signedUsd = (v: number) => (v > 0 ? '+' : '') + usd(v);
export const pct = (v: number, digits = 2) => `${(v * 100).toFixed(digits)}%`;
export const signedPct = (v: number, digits = 2) => (v > 0 ? '+' : '') + pct(v, digits);

export function price(v: number) {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  if (v >= 1) return v.toFixed(v >= 100 ? 2 : 4);
  if (v >= 0.01) return v.toFixed(5);
  return v.toPrecision(4);
}

export function qty(v: number) {
  if (v >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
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
