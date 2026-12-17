import type { Instrument, SecondSeries, SeriesQuality } from '../types';

/**
 * Parsers for Binance Public Data CSV files (pure string -> typed arrays).
 *
 * Spot kline columns: open_time, open, high, low, close, volume, close_time,
 *   quote_volume, trades, taker_buy_base, taker_buy_quote, ignore
 * Spot aggTrades columns: agg_trade_id, price, quantity, first_trade_id,
 *   last_trade_id, timestamp, is_buyer_maker, is_best_match
 *
 * Timestamps: spot files use milliseconds before 2025-01-01 and MICROSECONDS from
 * 2025-01-01 (see binance-public-data README). Units are detected per value, so a
 * window spanning the change, or a file with a header row, parses correctly.
 */

export type TimestampUnit = 's' | 'ms' | 'us' | 'ns';

/** Detect the unit of an epoch timestamp by magnitude. Valid for dates 1973..2286. */
export function timestampUnit(v: number): TimestampUnit {
  const a = Math.abs(v);
  if (a < 1e11) return 's';
  if (a < 1e14) return 'ms';
  if (a < 1e17) return 'us';
  return 'ns';
}

/** Normalise an epoch timestamp in s/ms/µs/ns to integer milliseconds. */
export function toEpochMs(v: number): number {
  switch (timestampUnit(v)) {
    case 's': return v * 1000;
    case 'ms': return Math.floor(v);
    case 'us': return Math.floor(v / 1000);
    case 'ns': return Math.floor(v / 1e6);
  }
}

/** Number of decimals in a price string once trailing zeros are removed ("121662.41000000" -> 2). */
export function significantDecimals(s: string): number {
  const dot = s.indexOf('.');
  if (dot < 0) return 0;
  let end = s.length;
  while (end > dot + 1 && s.charCodeAt(end - 1) === 48) end--;
  return end - dot - 1;
}

type Builder = { time: number[]; open: number[]; high: number[]; low: number[]; close: number[]; qv: number[]; tbq: number[]; trades: number[] };
const newBuilder = (): Builder => ({ time: [], open: [], high: [], low: [], close: [], qv: [], tbq: [], trades: [] });

function finish(b: Builder, instrument: Instrument, decimals: number, quality: SeriesQuality, source: SecondSeries['source']): SecondSeries {
  // Sort by time if needed and drop duplicate seconds (keep the last occurrence, as a re-published row supersedes).
  const n = b.time.length;
  let idx = Array.from({ length: n }, (_, i) => i);
  let sorted = true;
  for (let i = 1; i < n; i++) if (b.time[i] < b.time[i - 1]) { sorted = false; quality.outOfOrder++; }
  if (!sorted) idx.sort((x, y) => b.time[x] - b.time[y] || x - y);
  const keep: number[] = [];
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    if (keep.length && b.time[keep[keep.length - 1]] === b.time[i]) { keep[keep.length - 1] = i; quality.duplicates++; }
    else keep.push(i);
  }
  idx = keep;
  const pick = (arr: number[]) => Float64Array.from(idx, (i) => arr[i]);
  return {
    instrument,
    time: pick(b.time), open: pick(b.open), high: pick(b.high), low: pick(b.low), close: pick(b.close),
    quoteVolume: pick(b.qv), takerBuyQuote: pick(b.tbq), trades: pick(b.trades),
    priceIncrement: Math.pow(10, -Math.min(decimals, 12)),
    quality,
    source,
  };
}

function trackUnit(q: SeriesQuality, raw: number) {
  const u = timestampUnit(raw);
  if (q.rows === 0 || q.timestampUnit === u) q.timestampUnit = u;
  else q.timestampUnit = 'mixed';
}

/**
 * Parse a 1-second spot kline CSV. Rows outside [fromMs, toMs) are skipped.
 * Invalid rows (non-numeric, non-positive prices, high < low, close outside range) are dropped and counted.
 */
export function parseKlinesCsv(text: string, instrument: Instrument, range?: { fromMs: number; toMs: number }): SecondSeries {
  const b = newBuilder();
  const q: SeriesQuality = { rows: 0, droppedInvalid: 0, duplicates: 0, outOfOrder: 0, timestampUnit: 'ms' };
  let decimals = 0;
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    let nl = text.indexOf('\n', pos);
    if (nl < 0) nl = len;
    const line = text.slice(pos, nl).trim();
    pos = nl + 1;
    if (!line) continue;
    const c = line.split(',');
    const rawT = Number(c[0]);
    if (!Number.isFinite(rawT)) {
      if (q.rows === 0 && b.time.length === 0 && /[a-z]/i.test(c[0])) continue; // header row
      q.droppedInvalid++;
      continue;
    }
    if (c.length < 11) { q.droppedInvalid++; continue; }
    const t = toEpochMs(rawT);
    if (range && (t < range.fromMs || t >= range.toMs)) continue;
    trackUnit(q, rawT);
    q.rows++;
    const o = Number(c[1]), h = Number(c[2]), l = Number(c[3]), cl = Number(c[4]);
    const qv = Number(c[7]), tr = Number(c[8]), tbq = Number(c[10]);
    if (![o, h, l, cl, qv, tr, tbq].every(Number.isFinite) || o <= 0 || h <= 0 || l <= 0 || cl <= 0 || h < l || cl > h * (1 + 1e-9) || cl < l * (1 - 1e-9) || qv < 0 || tr < 0) {
      q.droppedInvalid++;
      continue;
    }
    for (let k = 1; k <= 4; k++) { const d = significantDecimals(c[k]); if (d > decimals) decimals = d; }
    b.time.push(t); b.open.push(o); b.high.push(h); b.low.push(l); b.close.push(cl); b.qv.push(qv); b.tbq.push(Math.min(tbq, qv)); b.trades.push(tr);
  }
  return finish(b, instrument, decimals, q, 'klines-1s');
}

/**
 * Parse a spot aggTrades CSV and aggregate it into genuine 1-second bars.
 * Only seconds that contain trades produce a row (gaps are filled later by the tape builder).
 */
export function parseAggTradesCsv(text: string, instrument: Instrument, range?: { fromMs: number; toMs: number }): SecondSeries {
  const q: SeriesQuality = { rows: 0, droppedInvalid: 0, duplicates: 0, outOfOrder: 0, timestampUnit: 'ms' };
  type Acc = { o: number; h: number; l: number; c: number; qv: number; tbq: number; tr: number; firstId: number; lastId: number };
  const bySecond = new Map<number, Acc>();
  const seenIds = new Set<number>();
  let decimals = 0;
  let lastT = -Infinity;
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    let nl = text.indexOf('\n', pos);
    if (nl < 0) nl = len;
    const line = text.slice(pos, nl).trim();
    pos = nl + 1;
    if (!line) continue;
    const c = line.split(',');
    const id = Number(c[0]);
    if (!Number.isFinite(id)) {
      if (q.rows === 0 && /[a-z]/i.test(c[0])) continue; // header
      q.droppedInvalid++;
      continue;
    }
    if (c.length < 7) { q.droppedInvalid++; continue; }
    const rawT = Number(c[5]);
    const price = Number(c[1]), qty = Number(c[2]), first = Number(c[3]), last = Number(c[4]);
    if (![rawT, price, qty, first, last].every(Number.isFinite) || price <= 0 || qty < 0) { q.droppedInvalid++; continue; }
    const t = toEpochMs(rawT);
    if (range && (t < range.fromMs || t >= range.toMs)) continue;
    trackUnit(q, rawT);
    q.rows++;
    if (seenIds.has(id)) { q.duplicates++; continue; }
    seenIds.add(id);
    if (t < lastT) q.outOfOrder++;
    lastT = Math.max(lastT, t);
    const d = significantDecimals(c[1]);
    if (d > decimals) decimals = d;
    const buyerMaker = /^true$/i.test(c[6].trim());
    const sec = Math.floor(t / 1000) * 1000;
    const pq = price * qty;
    const a = bySecond.get(sec);
    if (!a) {
      bySecond.set(sec, { o: price, h: price, l: price, c: price, qv: pq, tbq: buyerMaker ? 0 : pq, tr: Math.max(1, last - first + 1), firstId: id, lastId: id });
    } else {
      // Order within a second follows the aggregate trade id (exchange sequence), not file order.
      if (id < a.firstId) { a.o = price; a.firstId = id; }
      if (id > a.lastId) { a.c = price; a.lastId = id; }
      if (price > a.h) a.h = price;
      if (price < a.l) a.l = price;
      a.qv += pq;
      if (!buyerMaker) a.tbq += pq;
      a.tr += Math.max(1, last - first + 1);
    }
  }
  const b = newBuilder();
  for (const sec of [...bySecond.keys()].sort((x, y) => x - y)) {
    const a = bySecond.get(sec)!;
    b.time.push(sec); b.open.push(a.o); b.high.push(a.h); b.low.push(a.l); b.close.push(a.c); b.qv.push(a.qv); b.tbq.push(a.tbq); b.trades.push(a.tr);
  }
  const outOfOrder = q.outOfOrder;
  const s = finish(b, instrument, decimals, q, 'aggTrades');
  s.quality.outOfOrder = outOfOrder; // finish() sees sorted seconds; keep the source count
  return s;
}

/** Parse a Binance .CHECKSUM file: "<sha256>  <filename>". */
export function parseChecksumFile(text: string): { sha256: string; fileName: string } | null {
  const m = /^([0-9a-fA-F]{64})\s+\*?(\S+)\s*$/.exec(text.trim());
  return m ? { sha256: m[1].toLowerCase(), fileName: m[2] } : null;
}
