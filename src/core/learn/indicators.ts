import type { Candle } from '../market/types';

/**
 * Indicators for the Academy and the Coach (0.3.6). Pure functions over closed candles; index i only ever uses
 * candles 0..i, so nothing here can look ahead. Values before an indicator has enough data are null.
 */
export function sma(values: number[], n: number): Array<number | null> {
  const out: Array<number | null> = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  }
  return out;
}

export function ema(values: number[], n: number): Array<number | null> {
  const out: Array<number | null> = [];
  const k = 2 / (n + 1);
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (i < n - 1) { out.push(null); continue; }
    if (prev === null) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += values[j]; prev = s / n; }
    else prev = values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

/** Wilder RSI (0..100). */
export function rsi(values: number[], n = 14): Array<number | null> {
  const out: Array<number | null> = [null];
  let gain = 0, loss = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    const g = Math.max(0, d), l = Math.max(0, -d);
    if (i <= n) {
      gain += g; loss += l;
      if (i < n) { out.push(null); continue; }
      gain /= n; loss /= n;
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
    }
    out.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  }
  return out;
}

/** Average true range (Wilder). */
export function atr(c: Candle[], n = 14): Array<number | null> {
  const out: Array<number | null> = [];
  let prev: number | null = null;
  let acc = 0;
  for (let i = 0; i < c.length; i++) {
    const tr = i === 0 ? c[i].high - c[i].low : Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));
    if (i < n) { acc += tr; out.push(i === n - 1 ? (prev = acc / n) : null); continue; }
    prev = ((prev ?? tr) * (n - 1) + tr) / n;
    out.push(prev);
  }
  return out;
}

/** Swing highs and lows: a candle whose high (low) is the extreme of `w` candles either side. Only confirmed swings (w candles later) up to `upTo`. */
export function swings(c: Candle[], w = 3, upTo = c.length - 1): { highs: number[]; lows: number[] } {
  const highs: number[] = [], lows: number[] = [];
  for (let i = w; i <= upTo - w; i++) {
    let hi = true, lo = true;
    for (let j = i - w; j <= i + w; j++) {
      if (j === i) continue;
      if (c[j].high >= c[i].high) hi = false;
      if (c[j].low <= c[i].low) lo = false;
    }
    if (hi) highs.push(i);
    if (lo) lows.push(i);
  }
  return { highs, lows };
}

export type Trend = 'up' | 'down' | 'sideways';

/** Trend at candle i from the slope of the 20-period SMA and where price sits relative to it. */
export function trendAt(closes: number[], i: number, n = 20): Trend {
  const m = sma(closes.slice(0, i + 1), n);
  const now = m[i], before = m[Math.max(0, i - 5)];
  if (now == null || before == null) return 'sideways';
  const slope = (now - before) / before;
  if (slope > 0.0015 && closes[i] > now) return 'up';
  if (slope < -0.0015 && closes[i] < now) return 'down';
  return 'sideways';
}

/** Nearest support (below) and resistance (above) from confirmed swing levels before candle i. */
export function levelsAt(c: Candle[], i: number, w = 3): { support: number | null; resistance: number | null } {
  const s = swings(c, w, i);
  const price = c[i].close;
  const lows = s.lows.map((k) => c[k].low).filter((x) => x < price);
  const highs = s.highs.map((k) => c[k].high).filter((x) => x > price);
  return { support: lows.length ? Math.max(...lows) : null, resistance: highs.length ? Math.min(...highs) : null };
}

/** Volume of candle i relative to the average of the previous n candles. */
export function relVolume(c: Candle[], i: number, n = 20): number | null {
  if (i < n) return null;
  let s = 0;
  for (let j = i - n; j < i; j++) s += c[j].volume;
  return s > 0 ? c[i].volume / (s / n) : null;
}
